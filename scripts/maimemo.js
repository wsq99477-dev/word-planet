#!/usr/bin/env node
'use strict'

/**
 * 通过墨墨开放 API（https://open.maimemo.com/open/api/v1）获取单词数据，
 * 并把结果写入项目的词库初始化文件（words.init_data.json / db_init.json）。
 *
 * 用法：
 *   node scripts/maimemo.js query apple abandon           查询单词（打印音标、释义）
 *   node scripts/maimemo.js sync                          用墨墨数据刷新词库中已有单词的音标、释义
 *   node scripts/maimemo.js import --book book_cet4 --file words.txt   把词表导入指定词书
 *   node scripts/maimemo.js notepads                      列出账号下的云词本
 *   node scripts/maimemo.js notepads <id> --out words.txt 导出云词本里的单词
 *
 * Token 读取顺序：--token 参数 > 环境变量 MAIMEMO_TOKEN > scripts/.maimemo-token 文件
 */

const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const DB_DIR = path.join(ROOT, 'uniCloud-alipay', 'database')
const WORDS_FILE = path.join(DB_DIR, 'words.init_data.json')
const BOOKS_FILE = path.join(DB_DIR, 'word_books.init_data.json')
const DB_INIT_FILE = path.join(DB_DIR, 'db_init.json')
const TOKEN_FILE = path.join(__dirname, '.maimemo-token')

const API_BASE = 'https://open.maimemo.com/open/api/v1'
const BATCH_SIZE = 1000
const MAX_RETRY = 3

function parseArgs(argv) {
  const args = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '-h' || a === '--help') {
      args.help = true
    } else if (a.startsWith('--')) {
      const key = a.slice(2)
      const next = argv[i + 1]
      if (next === undefined || next.startsWith('--')) {
        args[key] = true
      } else {
        args[key] = next
        i++
      }
    } else {
      args._.push(a)
    }
  }
  return args
}

function readToken(args) {
  if (typeof args.token === 'string' && args.token.trim()) return args.token.trim()
  if (process.env.MAIMEMO_TOKEN && process.env.MAIMEMO_TOKEN.trim()) return process.env.MAIMEMO_TOKEN.trim()
  if (fs.existsSync(TOKEN_FILE)) {
    const t = fs.readFileSync(TOKEN_FILE, 'utf8').replace(/^\uFEFF/, '').trim()
    if (t) return t
  }
  throw new Error(
    '缺少墨墨开放 API Token：请设置环境变量 MAIMEMO_TOKEN，或把 Token 写入 scripts/.maimemo-token，或使用 --token 参数'
  )
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function request(token, method, urlPath, { query, body } = {}) {
  const url = new URL(API_BASE + urlPath)
  if (query) {
    Object.entries(query).forEach(([k, v]) => {
      if (v === undefined || v === null) return
      if (Array.isArray(v)) v.forEach((item) => url.searchParams.append(k, item))
      else url.searchParams.set(k, v)
    })
  }

  let lastErr
  for (let attempt = 0; attempt <= MAX_RETRY; attempt++) {
    if (attempt) await sleep(400 * 2 ** attempt)
    let res
    try {
      res = await fetch(url, {
        method,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          ...(body ? { 'Content-Type': 'application/json' } : {})
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20000)
      })
    } catch (err) {
      lastErr = new Error(`请求墨墨 API 失败（网络异常）：${err.message}`)
      continue
    }

    if (res.status === 429 || res.status >= 500) {
      lastErr = new Error(`请求墨墨 API 失败：HTTP ${res.status}`)
      continue
    }

    let json
    try {
      json = await res.json()
    } catch (err) {
      throw new Error(`墨墨 API 返回了非 JSON 内容（HTTP ${res.status}）`)
    }

    if (!res.ok || !json.success) {
      const detail = (json.errors || []).map((e) => `[${e.code}] ${e.msg}${e.info ? `（${e.info}）` : ''}`).join('; ') || `HTTP ${res.status}`
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          `墨墨 API 拒绝访问（HTTP ${res.status}）：${detail}。请检查 Token 是否有效、是否拥有该接口权限`
        )
      }
      throw new Error(`墨墨 API 返回错误：${detail}`)
    }
    return json.data || {}
  }
  throw lastErr
}

async function fetchVocabulary(token, spellings) {
  const unique = [...new Set(spellings.map((s) => String(s).trim()).filter(Boolean))]
  const bySpelling = new Map()
  for (let i = 0; i < unique.length; i += BATCH_SIZE) {
    const chunk = unique.slice(i, i + BATCH_SIZE)
    const data = await request(token, 'POST', '/memo/vocabulary/query', { body: { spellings: chunk } })
    ;(data.voc || []).forEach((voc) => bySpelling.set(String(voc.spelling).toLowerCase(), voc))
  }
  const missing = unique.filter((s) => !bySpelling.has(s.toLowerCase()))
  return { bySpelling, missing }
}

// 墨墨返回 [ˈæp(ə)l] 形式，项目里统一用 /ˈæp(ə)l/，优先使用英式音标
function toPhonetic(voc) {
  const raw = String(voc.phonetic_uk || voc.phonetic_us || '').trim()
  if (!raw) return ''
  const inner = raw.replace(/^[[/]\s*/, '').replace(/\s*[\]/]$/, '').trim()
  return inner ? `/${inner}/` : ''
}

function toMeaning(voc) {
  const interp = voc.interpretation && voc.interpretation.interpretation
  if (!interp) return ''
  return String(interp)
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ')
}

function formatVoc(voc) {
  return {
    word: voc.spelling,
    phonetic: toPhonetic(voc),
    meaning: toMeaning(voc)
  }
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
}

function compactObj(obj) {
  const body = Object.entries(obj)
    .map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    .join(', ')
  return `{ ${body} }`
}

// db_init.json 每个文档占一行，按原有排版还原，避免产生整文件 diff
function stringifyDbInit(dbInit) {
  const keys = Object.keys(dbInit)
  const lines = ['{']
  keys.forEach((key, ki) => {
    const data = Array.isArray(dbInit[key].data) ? dbInit[key].data : []
    lines.push(`  ${JSON.stringify(key)}: {`)
    if (!data.length) {
      lines.push('    "data": []')
    } else {
      lines.push('    "data": [')
      data.forEach((item, ii) => {
        lines.push('      ' + compactObj(item) + (ii < data.length - 1 ? ',' : ''))
      })
      lines.push('    ]')
    }
    lines.push('  }' + (ki < keys.length - 1 ? ',' : ''))
  })
  lines.push('}')
  return lines.join('\r\n') + '\r\n'
}

function writeWords(words) {
  fs.writeFileSync(WORDS_FILE, JSON.stringify(words, null, 2), 'utf8')
  const dbInit = readJson(DB_INIT_FILE)
  // 单词数据不再写进 db_init.json，改由云对象 importWords 从 words.data.json 导入云端
  dbInit.words = { data: [] }
  fs.writeFileSync(DB_INIT_FILE, stringifyDbInit(dbInit), 'utf8')
}

function writeBooks(books) {
  fs.writeFileSync(BOOKS_FILE, JSON.stringify(books, null, 2), 'utf8')
  const dbInit = readJson(DB_INIT_FILE)
  dbInit.word_books = { data: books }
  fs.writeFileSync(DB_INIT_FILE, stringifyDbInit(dbInit), 'utf8')
}

async function cmdQuery(token, args) {
  const spellings = args._.slice(1)
  if (!spellings.length) throw new Error('用法：node scripts/maimemo.js query <单词> [单词...]')
  const { bySpelling } = await fetchVocabulary(token, spellings)
  spellings.forEach((s) => {
    const voc = bySpelling.get(s.toLowerCase())
    if (!voc) {
      console.log(`${s}\t（墨墨词库未收录）`)
      return
    }
    const v = formatVoc(voc)
    console.log(`${v.word}\t${v.phonetic}\t${v.meaning}`)
  })
}

async function cmdSync(token, args) {
  const fillOnly = !!args['fill-only']
  const words = readJson(WORDS_FILE)
  const { bySpelling, missing } = await fetchVocabulary(
    token,
    words.map((w) => w.word)
  )

  const changes = []
  words.forEach((w, i) => {
    const voc = bySpelling.get(w.word.toLowerCase())
    if (!voc) return
    const v = formatVoc(voc)
    const next = { ...w }
    if (v.phonetic && (fillOnly ? !w.phonetic : true) && next.phonetic !== v.phonetic) next.phonetic = v.phonetic
    if (v.meaning && (fillOnly ? !w.meaning : true) && next.meaning !== v.meaning) next.meaning = v.meaning
    if (next.phonetic !== w.phonetic || next.meaning !== w.meaning) {
      words[i] = next
      changes.push({ word: w.word, before: w, after: next })
    }
  })

  if (changes.length) {
    writeWords(words)
    console.log(`已更新 ${changes.length} 个单词（音标、释义以墨墨为准，例句保持不变）：`)
    changes.forEach((c) => {
      console.log(`  ${c.word}：${c.before.meaning} → ${c.after.meaning}｜${c.before.phonetic} → ${c.after.phonetic}`)
    })
  } else {
    console.log('词库已是最新，没有需要更新的单词')
  }
  if (missing.length) console.log(`墨墨词库未收录（已跳过）：${missing.join(', ')}`)
}

function parseWordList(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')
  const list = []
  const seen = new Set()
  raw.split(/\r?\n/).forEach((line) => {
    const s = line.trim()
    if (!s || s.startsWith('#') || s.startsWith('//')) return
    const key = s.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    list.push(s)
  })
  return list
}

async function cmdImport(token, args) {
  const bookId = typeof args.book === 'string' ? args.book : ''
  const file = typeof args.file === 'string' ? args.file : ''
  if (!bookId || !file) {
    throw new Error('用法：node scripts/maimemo.js import --book <词书id> --file <单词表文件> [--book-name 名称] [--level 标签] [--description 简介]')
  }
  const filePath = path.resolve(process.cwd(), file)
  if (!fs.existsSync(filePath)) throw new Error(`找不到单词表文件：${filePath}`)

  const input = parseWordList(filePath)
  if (!input.length) throw new Error('单词表里没有内容（每行一个单词）')

  const words = readJson(WORDS_FILE)
  const books = readJson(BOOKS_FILE)
  let book = books.find((b) => b._id === bookId)
  if (!book) {
    if (typeof args['book-name'] !== 'string') {
      throw new Error(`词书 ${bookId} 不存在。如需新建词书，请加上 --book-name "词书名称" [--level 标签] [--description 简介]`)
    }
    if (!/^[a-zA-Z0-9_]+$/.test(bookId)) throw new Error('词书 id 只能包含字母、数字和下划线')
    book = {
      _id: bookId,
      name: args['book-name'],
      description: typeof args.description === 'string' ? args.description : '',
      level: typeof args.level === 'string' ? args.level : '',
      order: books.reduce((m, b) => Math.max(m, b.order || 0), 0) + 1
    }
    books.push(book)
    writeBooks(books)
    console.log(`已新建词书：${book.name}（${book._id}）`)
  }

  const existing = words.filter((w) => w.book_id === bookId)
  const existingSet = new Set(existing.map((w) => String(w.word).toLowerCase()))
  const skipped = input.filter((s) => existingSet.has(s.toLowerCase()))
  const candidates = input.filter((s) => !existingSet.has(s.toLowerCase()))
  if (!candidates.length) {
    console.log(`词书《${book.name}》已包含全部 ${input.length} 个单词，无需导入`)
    return
  }

  const { bySpelling, missing } = await fetchVocabulary(token, candidates)

  const prefix = bookId.replace(/^book_/, '') || bookId
  const idPattern = new RegExp('^' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '_(\\d+)$')
  let nextSeq =
    existing.reduce((max, w) => {
      const m = idPattern.exec(w._id || '')
      return m ? Math.max(max, Number(m[1])) : max
    }, 0) + 1
  let nextOrder = existing.reduce((max, w) => Math.max(max, w.order || 0), 0) + 1

  const added = []
  candidates.forEach((spelling) => {
    const voc = bySpelling.get(spelling.toLowerCase())
    if (!voc) return
    const v = formatVoc(voc)
    added.push({
      _id: `${prefix}_${String(nextSeq++).padStart(2, '0')}`,
      book_id: bookId,
      word: voc.spelling,
      phonetic: v.phonetic,
      meaning: v.meaning,
      example: '',
      example_cn: '',
      order: nextOrder++
    })
  })

  if (added.length) writeWords(words.concat(added))

  console.log(`词书《${book.name}》导入完成：新增 ${added.length} 个，已存在跳过 ${skipped.length} 个`)
  if (added.length) console.log(`新增：${added.map((w) => w.word).join(', ')}`)
  if (skipped.length) console.log(`已存在：${skipped.join(', ')}`)
  if (missing.length) console.log(`墨墨词库未收录（未导入）：${missing.join(', ')}`)
}

async function cmdNotepads(token, args) {
  const id = args._[1]
  if (!id) {
    // 该接口单页最多 10 条，循环翻页取完
    const list = []
    for (let offset = 0; ; offset += 10) {
      const data = await request(token, 'GET', '/memo/notepads', { query: { limit: 10, offset } })
      const page = data.notepads || []
      list.push(...page)
      if (page.length < 10) break
    }
    if (!list.length) {
      console.log('当前账号没有云词本。可以在墨墨 App 中创建云词本，再回来导出其中的单词。')
      return
    }
    list.forEach((n) => console.log(`${n.id}\t${n.title}\t${n.brief || ''}`))
    return
  }

  const data = await request(token, 'GET', `/memo/notepads/${encodeURIComponent(id)}`)
  const notepad = data.notepad || {}
  const words = [
    ...new Set(
      (notepad.list || [])
        .filter((it) => it.type === 'WORD' || it.type === 'DRAFT_WORD')
        .map((it) => it.word)
        .filter(Boolean)
    )
  ]

  if (typeof args.out === 'string') {
    const outPath = path.resolve(process.cwd(), args.out)
    fs.writeFileSync(outPath, words.join('\n') + '\n', 'utf8')
    console.log(`云词本《${notepad.title || id}》共 ${words.length} 个单词，已写入 ${outPath}`)
    console.log(`接着可以执行：node scripts/maimemo.js import --book <词书id> --file ${args.out}`)
  } else {
    console.log(words.join('\n'))
  }
}

const USAGE = `墨墨开放 API 词库工具

用法：
  node scripts/maimemo.js query <单词...>                      查询单词的音标和释义
  node scripts/maimemo.js sync [--fill-only]                   用墨墨数据刷新词库已有单词的音标、释义
  node scripts/maimemo.js import --book <id> --file <词表文件>  把词表导入词书（可加 --book-name/--level/--description 新建词书）
  node scripts/maimemo.js notepads                             列出账号下的云词本
  node scripts/maimemo.js notepads <词本id> [--out <文件>]      导出云词本中的单词

Token 读取顺序：--token 参数 > 环境变量 MAIMEMO_TOKEN > scripts/.maimemo-token 文件`

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cmd = args._[0]
  if (!cmd || args.help || cmd === 'help') {
    console.log(USAGE)
    return
  }
  const token = readToken(args)
  if (cmd === 'query') return cmdQuery(token, args)
  if (cmd === 'sync') return cmdSync(token, args)
  if (cmd === 'import') return cmdImport(token, args)
  if (cmd === 'notepads') return cmdNotepads(token, args)
  throw new Error(`未知命令：${cmd}\n\n${USAGE}`)
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`\n错误：${err.message}`)
    process.exitCode = 1
  })
}

module.exports = { parseArgs, formatVoc, stringifyDbInit, parseWordList, readJson, writeWords, writeBooks, fetchVocabulary }
