'use strict'

const crypto = require('crypto')
const fs = require('fs')
const path = require('path')

const db = uniCloud.database()
const dbCmd = db.command
const usersCol = db.collection('users')
const booksCol = db.collection('word_books')
const wordsCol = db.collection('words')
const progressCol = db.collection('user_word_progress')
const logsCol = db.collection('study_logs')

// 生产环境请把密钥改为通过云函数环境变量或 uni-config-center 注入
const TOKEN_SECRET = 'word-planet-demo-secret-please-change'
const TOKEN_TTL = 7 * 24 * 60 * 60 * 1000
const DAY = 24 * 60 * 60 * 1000
const MAX_LEVEL = 5
// 下标即记忆等级：Lv.1 隔 1 天、Lv.2 隔 2 天、Lv.3 隔 4 天、Lv.4 隔 7 天、Lv.5 隔 15 天
const LEVEL_INTERVALS = [0, 1, 2, 4, 7, 15]
const DEFAULT_DAILY_GOAL = 20
const UNAUTHORIZED = '登录已过期，请重新登录'
const MAIMEMO_API = 'https://open.maimemo.com/open/api/v1'
const MAIMEMO_BATCH = 100
const MAIMEMO_MAX_WORDS = 200

function ok(data) {
  return { code: 0, msg: 'ok', data: data === undefined ? null : data }
}

function fail(msg, code = 1) {
  return { code, msg }
}

function hashPassword(password, salt) {
  return crypto.createHash('sha256').update(salt + ':' + password).digest('hex')
}

function signToken(uid) {
  const payload = Buffer.from(JSON.stringify({ uid, exp: Date.now() + TOKEN_TTL })).toString('hex')
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('hex')
  return payload + '.' + sig
}

function parseToken(token) {
  if (!token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(parts[0]).digest('hex')
  const a = Buffer.from(parts[1], 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    const payload = JSON.parse(Buffer.from(parts[0], 'hex').toString('utf8'))
    if (!payload.uid || !payload.exp || payload.exp < Date.now()) return null
    return payload
  } catch (e) {
    return null
  }
}

async function getDoc(col, id) {
  if (!id) return null
  try {
    const res = await col.doc(id).get()
    return res.data && res.data[0] ? res.data[0] : null
  } catch (e) {
    return null
  }
}

async function requireUser(token) {
  const payload = parseToken(token)
  if (!payload) return null
  return await getDoc(usersCol, payload.uid)
}

function publicUser(user) {
  return {
    _id: user._id,
    username: user.username,
    nickname: user.nickname || user.username,
    daily_goal: user.daily_goal || DEFAULT_DAILY_GOAL,
    current_book_id: user.current_book_id || ''
  }
}

// 以北京时间自然日划分学习记录
function dateStr(ts = Date.now()) {
  const d = new Date(ts + 8 * 3600 * 1000)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return y + '-' + m + '-' + day
}

function emptyLog(userId, date) {
  return { user_id: userId, date, new_count: 0, review_count: 0, correct_count: 0, wrong_count: 0 }
}

async function getTodayLog(userId) {
  const date = dateStr()
  const res = await logsCol.where({ user_id: userId, date }).limit(1).get()
  return res.data[0] || emptyLog(userId, date)
}

async function incLog(userId, increments) {
  const date = dateStr()
  const res = await logsCol.where({ user_id: userId, date }).limit(1).get()
  const existing = res.data[0]
  if (existing) {
    const upd = {}
    Object.keys(increments).forEach((k) => {
      upd[k] = dbCmd.inc(increments[k])
    })
    await logsCol.doc(existing._id).update(upd)
    return
  }
  const doc = emptyLog(userId, date)
  Object.keys(increments).forEach((k) => {
    doc[k] = (doc[k] || 0) + increments[k]
  })
  await logsCol.add(doc)
}

async function computeStreak(userId) {
  const res = await logsCol.where({ user_id: userId }).orderBy('date', 'desc').limit(400).get()
  const active = new Set()
  res.data.forEach((l) => {
    if ((l.new_count || 0) + (l.review_count || 0) > 0) active.add(l.date)
  })
  let streak = 0
  let cursor = Date.now()
  // 今天还没学习时，连续打卡从昨天往前算
  if (!active.has(dateStr(cursor))) cursor -= DAY
  while (active.has(dateStr(cursor))) {
    streak += 1
    cursor -= DAY
  }
  return streak
}

// 每次实时读盘解析内置 JSON（不能用 require，否则本地运行的进程会缓存旧文件，重建词库后读到旧数据）
function readBundledJson(fileName) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, fileName), 'utf8'))
}

async function getLearnedWordIds(userId, bookId) {
  const ids = new Set()
  const pageSize = 500
  for (let skip = 0; skip < 50000; skip += pageSize) {
    const res = await progressCol
      .where({ user_id: userId, book_id: bookId })
      .field({ word_id: true })
      .skip(skip)
      .limit(pageSize)
      .get()
    res.data.forEach((p) => ids.add(p.word_id))
    if (res.data.length < pageSize) break
  }
  return ids
}

// 墨墨开放 API Token：优先读环境变量 MAIMEMO_TOKEN，其次读本目录下的 maimemo-token.json
function getMaimemoToken() {
  if (process.env.MAIMEMO_TOKEN && String(process.env.MAIMEMO_TOKEN).trim()) {
    return String(process.env.MAIMEMO_TOKEN).trim()
  }
  try {
    const cfg = require('./maimemo-token.json')
    if (cfg && cfg.token) return String(cfg.token).trim()
  } catch (e) {
    // 未配置 Token 文件时留空，由调用方提示
  }
  return ''
}

// 墨墨返回 [ˈæp(ə)l]，项目内统一成 /ˈæp(ə)l/，优先英式音标
function maimemoPhonetic(voc) {
  const raw = String(voc.phonetic_uk || voc.phonetic_us || '').trim()
  if (!raw) return ''
  const inner = raw.replace(/^[[/]\s*/, '').replace(/\s*[\]/]$/, '').trim()
  return inner ? '/' + inner + '/' : ''
}

function maimemoMeaning(voc) {
  const interp = voc.interpretation && voc.interpretation.interpretation
  if (!interp) return ''
  return String(interp)
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ')
}

async function maimemoQuery(spellings) {
  const token = getMaimemoToken()
  if (!token) {
    const err = new Error('MAIMEMO_TOKEN_MISSING')
    err.maimemo = 'missing'
    throw err
  }
  const url = MAIMEMO_API + '/memo/vocabulary/query'
  let lastErr = null
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 500))
    let res
    try {
      res = await uniCloud.httpclient.request(url, {
        method: 'POST',
        data: { spellings },
        contentType: 'json',
        dataType: 'json',
        headers: { Accept: 'application/json', Authorization: 'Bearer ' + token },
        timeout: 10000
      })
    } catch (e) {
      lastErr = e
      continue
    }
    if (res.status === 401 || res.status === 403) {
      const err = new Error('MAIMEMO_AUTH')
      err.maimemo = 'auth'
      throw err
    }
    if (res.status === 429 || res.status >= 500) {
      lastErr = new Error('Maimemo HTTP ' + res.status)
      continue
    }
    const body = res.data || {}
    if (!body.success) {
      const detail = (body.errors || []).map((e2) => '[' + e2.code + '] ' + e2.msg).join('; ')
      throw new Error(detail || 'Maimemo API error')
    }
    return (body.data && body.data.voc) || []
  }
  throw lastErr || new Error('Maimemo request failed')
}

module.exports = {
  async register(token, payload) {
    const data = payload || {}
    const username = String(data.username || '').trim()
    const password = String(data.password || '')
    const nickname = String(data.nickname || '').trim() || username
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) return fail('用户名需为 3-20 位字母、数字或下划线')
    if (password.length < 6 || password.length > 32) return fail('密码长度需为 6-32 位')
    if (nickname.length > 20) return fail('昵称不能超过 20 个字')

    const exists = await usersCol.where({ username }).limit(1).get()
    if (exists.data.length) return fail('该用户名已被注册')

    const salt = crypto.randomBytes(16).toString('hex')
    const firstBook = await booksCol.orderBy('order', 'asc').limit(1).get()
    const currentBookId = firstBook.data[0] ? firstBook.data[0]._id : ''
    const addRes = await usersCol.add({
      username,
      nickname,
      salt,
      password_hash: hashPassword(password, salt),
      daily_goal: DEFAULT_DAILY_GOAL,
      current_book_id: currentBookId,
      created_at: Date.now()
    })
    const user = {
      _id: addRes.id,
      username,
      nickname,
      daily_goal: DEFAULT_DAILY_GOAL,
      current_book_id: currentBookId
    }
    return ok({ token: signToken(addRes.id), user })
  },

  async login(token, payload) {
    const data = payload || {}
    const username = String(data.username || '').trim()
    const password = String(data.password || '')
    if (!username || !password) return fail('请输入用户名和密码')
    const res = await usersCol.where({ username }).limit(1).get()
    const user = res.data[0]
    if (!user || !user.salt || hashPassword(password, user.salt) !== user.password_hash) {
      return fail('用户名或密码错误')
    }
    return ok({ token: signToken(user._id), user: publicUser(user) })
  },

  async me(token) {
    const user = await requireUser(token)
    if (!user) return fail(UNAUTHORIZED, 401)
    return ok(publicUser(user))
  },

  async getHome(token) {
    const user = await requireUser(token)
    if (!user) return fail(UNAUTHORIZED, 401)
    const dailyGoal = user.daily_goal || DEFAULT_DAILY_GOAL
    const book = await getDoc(booksCol, user.current_book_id)
    const todayLog = await getTodayLog(user._id)

    let newAvailable = 0
    if (book) {
      const totalRes = await wordsCol.where({ book_id: book._id }).count()
      const learnedRes = await progressCol.where({ user_id: user._id, book_id: book._id }).count()
      newAvailable = Math.max(0, (totalRes.total || 0) - (learnedRes.total || 0))
    }
    const remainingByGoal = Math.max(0, dailyGoal - (todayLog.new_count || 0))
    const dueRes = await progressCol
      .where({ user_id: user._id, next_review_at: dbCmd.lte(Date.now()) })
      .count()

    return ok({
      user: publicUser(user),
      book: book
        ? { _id: book._id, name: book.name, description: book.description || '', level: book.level || '' }
        : null,
      today: {
        new_count: todayLog.new_count || 0,
        review_count: todayLog.review_count || 0,
        correct_count: todayLog.correct_count || 0,
        wrong_count: todayLog.wrong_count || 0
      },
      daily_goal: dailyGoal,
      new_remaining: Math.min(remainingByGoal, newAvailable),
      due_count: dueRes.total || 0,
      streak: await computeStreak(user._id)
    })
  },

  async getBooks(token) {
    const user = await requireUser(token)
    if (!user) return fail(UNAUTHORIZED, 401)
    const booksRes = await booksCol.orderBy('order', 'asc').limit(50).get()
    const list = []
    for (const book of booksRes.data) {
      const totalRes = await wordsCol.where({ book_id: book._id }).count()
      const learnedRes = await progressCol.where({ user_id: user._id, book_id: book._id }).count()
      const masteredRes = await progressCol
        .where({ user_id: user._id, book_id: book._id, level: MAX_LEVEL })
        .count()
      list.push({
        _id: book._id,
        name: book.name,
        description: book.description || '',
        level: book.level || '',
        order: book.order || 0,
        total: totalRes.total || 0,
        learned: learnedRes.total || 0,
        mastered: masteredRes.total || 0,
        is_current: book._id === user.current_book_id
      })
    }
    const wordCount = list.reduce((sum, b) => sum + b.total, 0)
    return ok({ book_count: list.length, word_count: wordCount, list })
  },

  async setCurrentBook(token, bookId) {
    const user = await requireUser(token)
    if (!user) return fail(UNAUTHORIZED, 401)
    const book = await getDoc(booksCol, String(bookId || ''))
    if (!book) return fail('词书不存在')
    await usersCol.doc(user._id).update({ current_book_id: book._id })
    return ok({ current_book_id: book._id })
  },

  async getStudyQueue(token, mode) {
    const user = await requireUser(token)
    if (!user) return fail(UNAUTHORIZED, 401)

    if (mode === 'new') {
      if (!user.current_book_id) return ok({ list: [], message: '请先在词库中选择一本词书' })
      const todayLog = await getTodayLog(user._id)
      const remaining = Math.max(0, (user.daily_goal || DEFAULT_DAILY_GOAL) - (todayLog.new_count || 0))
      if (remaining === 0) return ok({ list: [], message: '今日新词目标已完成，去复习巩固一下吧' })

      const learned = await getLearnedWordIds(user._id, user.current_book_id)
      const list = []
      const pageSize = 500
      for (let skip = 0; skip < 50000 && list.length < remaining; skip += pageSize) {
        const wordsRes = await wordsCol
          .where({ book_id: user.current_book_id })
          .orderBy('order', 'asc')
          .skip(skip)
          .limit(pageSize)
          .get()
        for (const w of wordsRes.data) {
          if (learned.has(w._id)) continue
          list.push({
            _id: w._id,
            word: w.word,
            phonetic: w.phonetic || '',
            meaning: w.meaning,
            example: w.example || '',
            example_cn: w.example_cn || '',
            is_new: true,
            level: 0
          })
          if (list.length >= remaining) break
        }
        if (wordsRes.data.length < pageSize) break
      }
      if (!list.length) return ok({ list: [], message: '当前词书的单词都已学过啦，去词库换一本吧' })
      return ok({ list })
    }

    if (mode === 'review') {
      const progRes = await progressCol
        .where({ user_id: user._id, next_review_at: dbCmd.lte(Date.now()) })
        .orderBy('next_review_at', 'asc')
        .limit(50)
        .get()
      if (!progRes.data.length) return ok({ list: [], message: '暂无需要复习的单词，先去学点新词吧' })

      const ids = progRes.data.map((p) => p.word_id)
      const wordsRes = await wordsCol.where({ _id: dbCmd.in(ids) }).limit(100).get()
      const map = {}
      wordsRes.data.forEach((w) => {
        map[w._id] = w
      })
      const list = []
      progRes.data.forEach((p) => {
        const w = map[p.word_id]
        if (!w) return
        list.push({
          _id: w._id,
          word: w.word,
          phonetic: w.phonetic || '',
          meaning: w.meaning,
          example: w.example || '',
          example_cn: w.example_cn || '',
          is_new: false,
          level: p.level || 0
        })
      })
      return ok({ list })
    }

    return fail('未知的学习模式')
  },

  async submitAnswer(token, payload) {
    const user = await requireUser(token)
    if (!user) return fail(UNAUTHORIZED, 401)
    const data = payload || {}
    const wordId = String(data.wordId || '')
    const correct = !!data.correct
    const word = await getDoc(wordsCol, wordId)
    if (!word) return fail('单词不存在')

    const now = Date.now()
    const existRes = await progressCol.where({ user_id: user._id, word_id: wordId }).limit(1).get()
    const progress = existRes.data[0]
    const level = progress ? progress.level || 0 : 0

    let newLevel
    let nextReviewAt
    if (correct) {
      newLevel = Math.min(level + 1, MAX_LEVEL)
      nextReviewAt = now + LEVEL_INTERVALS[newLevel] * DAY
    } else {
      newLevel = 0
      // 答错后立即进入待复习队列，首页“复习巩固”马上能看到
      nextReviewAt = now
    }

    const increments = correct ? { correct_count: 1 } : { wrong_count: 1 }
    if (!progress) {
      await progressCol.add({
        user_id: user._id,
        book_id: word.book_id,
        word_id: wordId,
        level: newLevel,
        right_count: correct ? 1 : 0,
        wrong_count: correct ? 0 : 1,
        created_at: now,
        updated_at: now,
        last_review_at: now,
        next_review_at: nextReviewAt
      })
      increments.new_count = 1
    } else {
      await progressCol.doc(progress._id).update({
        level: newLevel,
        next_review_at: nextReviewAt,
        last_review_at: now,
        updated_at: now,
        right_count: dbCmd.inc(correct ? 1 : 0),
        wrong_count: dbCmd.inc(correct ? 0 : 1)
      })
      increments.review_count = 1
    }

    await incLog(user._id, increments)
    return ok({ level: newLevel, next_review_at: nextReviewAt })
  },

  async getStats(token) {
    const user = await requireUser(token)
    if (!user) return fail(UNAUTHORIZED, 401)

    const learnedRes = await progressCol.where({ user_id: user._id }).count()
    const masteredRes = await progressCol.where({ user_id: user._id, level: MAX_LEVEL }).count()
    const logsRes = await logsCol.where({ user_id: user._id }).orderBy('date', 'desc').limit(400).get()

    let newTotal = 0
    let reviewTotal = 0
    let correctTotal = 0
    let wrongTotal = 0
    const logMap = {}
    logsRes.data.forEach((l) => {
      logMap[l.date] = l
      newTotal += l.new_count || 0
      reviewTotal += l.review_count || 0
      correctTotal += l.correct_count || 0
      wrongTotal += l.wrong_count || 0
    })
    const answers = correctTotal + wrongTotal
    const accuracy = answers ? Math.round((correctTotal * 100) / answers) : 0

    const week = []
    const todayStr = dateStr()
    for (let i = 6; i >= 0; i--) {
      const d = dateStr(Date.now() - i * DAY)
      const log = logMap[d]
      week.push({
        date: d,
        label: d.slice(5),
        count: log ? (log.new_count || 0) + (log.review_count || 0) : 0,
        is_today: d === todayStr
      })
    }

    const booksRes = await booksCol.orderBy('order', 'asc').limit(50).get()
    const books = []
    for (const book of booksRes.data) {
      const totalRes = await wordsCol.where({ book_id: book._id }).count()
      const learnedBook = await progressCol.where({ user_id: user._id, book_id: book._id }).count()
      const masteredBook = await progressCol
        .where({ user_id: user._id, book_id: book._id, level: MAX_LEVEL })
        .count()
      books.push({
        _id: book._id,
        name: book.name,
        total: totalRes.total || 0,
        learned: learnedBook.total || 0,
        mastered: masteredBook.total || 0
      })
    }

    return ok({
      summary: {
        learned: learnedRes.total || 0,
        mastered: masteredRes.total || 0,
        streak: await computeStreak(user._id),
        accuracy,
        new_total: newTotal,
        review_total: reviewTotal,
        total_answers: answers
      },
      week,
      books
    })
  },

  // 实时向墨墨开放 API 查询单词，返回统一结构；不写入本地 words 表
  async lookupWords(token, spellings) {
    const user = await requireUser(token)
    if (!user) return fail(UNAUTHORIZED, 401)

    const input = Array.isArray(spellings) ? spellings : [spellings]
    const wanted = []
    const seen = new Set()
    input.forEach((s) => {
      const w = String(s === undefined || s === null ? '' : s).trim()
      if (!w) return
      const key = w.toLowerCase()
      if (seen.has(key)) return
      seen.add(key)
      wanted.push(w)
    })
    if (!wanted.length) return fail('请提供要查询的单词')
    if (wanted.length > MAIMEMO_MAX_WORDS) return fail('一次最多查询 ' + MAIMEMO_MAX_WORDS + ' 个单词')

    let vocs = []
    try {
      for (let i = 0; i < wanted.length; i += MAIMEMO_BATCH) {
        const chunk = wanted.slice(i, i + MAIMEMO_BATCH)
        vocs = vocs.concat(await maimemoQuery(chunk))
      }
    } catch (err) {
      if (err && err.maimemo === 'missing') return fail('服务端未配置墨墨开放 API Token')
      if (err && err.maimemo === 'auth') return fail('墨墨开放 API 鉴权失败，请检查服务端 Token 是否有效')
      console.error('[maimemo] lookupWords', err)
      return fail('墨墨接口暂时不可用，请稍后重试')
    }

    const map = {}
    vocs.forEach((voc) => {
      map[String(voc.spelling).toLowerCase()] = {
        word: voc.spelling,
        phonetic: maimemoPhonetic(voc),
        meaning: maimemoMeaning(voc)
      }
    })
    const list = []
    const notFound = []
    wanted.forEach((w) => {
      const item = map[w.toLowerCase()]
      if (item) list.push(item)
      else notFound.push(w)
    })
    return ok({ list, not_found: notFound })
  },

  // 用墨墨数据刷新云端 words 集合里所有单词的音标、释义（例句不动），返回更新摘要
  async syncWords(token) {
    const user = await requireUser(token)
    if (!user) return fail(UNAUTHORIZED, 401)

    const words = []
    for (let skip = 0; ; skip += 100) {
      const res = await wordsCol.orderBy('_id', 'asc').skip(skip).limit(100).get()
      res.data.forEach((w) => words.push(w))
      if (res.data.length < 100) break
    }
    if (!words.length) return fail('云端 words 集合还是空的，请先在控制台初始化数据库')

    const spellings = []
    const seen = new Set()
    words.forEach((w) => {
      const key = String(w.word || '').trim().toLowerCase()
      if (!key || seen.has(key)) return
      seen.add(key)
      spellings.push(key)
    })

    let vocs = []
    try {
      for (let i = 0; i < spellings.length; i += MAIMEMO_BATCH) {
        vocs = vocs.concat(await maimemoQuery(spellings.slice(i, i + MAIMEMO_BATCH)))
      }
    } catch (err) {
      if (err && err.maimemo === 'missing') return fail('服务端未配置墨墨开放 API Token')
      if (err && err.maimemo === 'auth') return fail('墨墨开放 API 鉴权失败，请检查服务端 Token 是否有效')
      console.error('[maimemo] syncWords', err)
      return fail('墨墨接口暂时不可用，请稍后重试')
    }

    const map = {}
    vocs.forEach((voc) => {
      map[String(voc.spelling).toLowerCase()] = {
        phonetic: maimemoPhonetic(voc),
        meaning: maimemoMeaning(voc)
      }
    })

    const updated = []
    const notFound = []
    const seenMissing = new Set()
    for (const w of words) {
      const key = String(w.word || '').trim().toLowerCase()
      const item = map[key]
      if (!item) {
        if (key && !seenMissing.has(key)) {
          seenMissing.add(key)
          notFound.push(w.word)
        }
        continue
      }
      const patch = {}
      if (item.phonetic && item.phonetic !== w.phonetic) patch.phonetic = item.phonetic
      if (item.meaning && item.meaning !== w.meaning) patch.meaning = item.meaning
      if (!Object.keys(patch).length) continue
      await wordsCol.doc(w._id).update(patch)
      updated.push(w.word)
    }

    return ok({ total: words.length, updated: updated.length, words: updated, not_found: notFound })
  },

  // 把内置的墨墨词库数据（words.data.json）导入云端 words 集合：已有的按内置数据更新，缺少的批量新增
  async importWords(token) {
    const user = await requireUser(token)
    if (!user) return fail(UNAUTHORIZED, 401)

    let initWords
    try {
      initWords = readBundledJson('words.data.json')
    } catch (e) {
      return fail('未找到或无法解析内置词库文件 words.data.json')
    }
    if (!Array.isArray(initWords) || !initWords.length) return fail('内置词库文件为空')

    // 先把词书元信息写入 word_books（新增词书、调整顺序，已存在则覆盖同名文档）
    let initBooks = []
    try {
      initBooks = readBundledJson('books.data.json')
    } catch (e) {
      initBooks = []
    }
    for (const book of Array.isArray(initBooks) ? initBooks : []) {
      if (!book || !book._id) continue
      await booksCol.doc(book._id).set({
        name: book.name,
        description: book.description || '',
        level: book.level || '',
        order: book.order || 0
      })
    }

    const existing = new Set()
    const pageSize = 500
    for (let skip = 0; skip < 50000; skip += pageSize) {
      const res = await wordsCol.field({ _id: true }).skip(skip).limit(pageSize).get()
      res.data.forEach((w) => existing.add(w._id))
      if (res.data.length < pageSize) break
    }

    let updated = 0
    const toAdd = []
    for (const w of initWords) {
      if (existing.has(w._id)) {
        await wordsCol.doc(w._id).update({
          book_id: w.book_id,
          word: w.word,
          phonetic: w.phonetic || '',
          meaning: w.meaning,
          example: w.example || '',
          example_cn: w.example_cn || '',
          order: w.order
        })
        updated++
      } else {
        toAdd.push(w)
      }
    }
    let added = 0
    try {
      for (let i = 0; i < toAdd.length; i += 100) {
        const chunk = toAdd.slice(i, i + 100)
        await wordsCol.add(chunk)
        added += chunk.length
      }
    } catch (e) {
      return fail(`新增单词中断：已新增 ${added} / ${toAdd.length}，错误：${(e && e.message) || e}（重新运行会从剩余词继续补齐）`)
    }

    const booksRes = await booksCol.orderBy('order', 'asc').limit(50).get()
    const bookCounts = {}
    for (const book of booksRes.data) {
      const res = await wordsCol.where({ book_id: book._id }).count()
      bookCounts[book._id] = res.total || 0
    }
    return ok({ total: initWords.length, added: added, updated: updated, book_counts: bookCounts })
  },

  async updateSettings(token, payload) {
    const user = await requireUser(token)
    if (!user) return fail(UNAUTHORIZED, 401)
    const data = payload || {}
    const upd = {}

    if (data.daily_goal !== undefined) {
      const goal = Number(data.daily_goal)
      if (!Number.isInteger(goal) || goal < 5 || goal > 100) return fail('每日目标需为 5-100 之间的整数')
      upd.daily_goal = goal
    }
    if (data.nickname !== undefined) {
      const nickname = String(data.nickname || '').trim()
      if (!nickname || nickname.length > 20) return fail('昵称需为 1-20 个字')
      upd.nickname = nickname
    }
    if (!Object.keys(upd).length) return fail('没有需要更新的内容')

    await usersCol.doc(user._id).update(upd)
    return ok(publicUser(Object.assign({}, user, upd)))
  }
}
