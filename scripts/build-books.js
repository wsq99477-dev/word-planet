#!/usr/bin/env node
'use strict'

/**
 * 用公开的四级/六级/考研大纲词表作为单词目录，逐词调用墨墨开放 API 取音标与官方释义，
 * 重建项目的词书（保留原有精选词条及其例句），并把词库、词书打包给云对象用于导入云端。
 *
 * 用法：node scripts/build-books.js
 */

const fs = require('fs')
const path = require('path')
const { formatVoc, fetchVocabulary, readJson, writeWords, writeBooks } = require('./maimemo.js')

const ROOT = path.resolve(__dirname, '..')
const DB_DIR = path.join(ROOT, 'uniCloud-alipay', 'database')
const WORDS_FILE = path.join(DB_DIR, 'words.init_data.json')
const BOOKS_FILE = path.join(DB_DIR, 'word_books.init_data.json')
const CLOUD_DIR = path.join(ROOT, 'uniCloud-alipay', 'cloudfunctions', 'study-api')
const CLOUD_BUNDLE = path.join(CLOUD_DIR, 'words.data.json')
const CLOUD_BOOKS_BUNDLE = path.join(CLOUD_DIR, 'books.data.json')
const CACHE_DIR = path.join(__dirname, '.cache')
const TOKEN_FILE = path.join(__dirname, '.maimemo-token')

const SOURCES = [
  {
    bookId: 'book_cet4',
    prefix: 'cet4',
    url: 'https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/cet4-outline.json',
    cache: 'cet4-outline.json'
  },
  {
    bookId: 'book_cet6',
    prefix: 'cet6',
    url: 'https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/cet6-outline.json',
    cache: 'cet6-outline.json'
  },
  {
    bookId: 'book_kaoyan',
    prefix: 'kaoyan',
    url: 'https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/kaoyan-outline.json',
    cache: 'kaoyan-outline.json'
  }
]

// 词书信息（order 决定词库页展示顺序：四级 -> 六级 -> 考研）
const BOOK_META = [
  {
    _id: 'book_cet4',
    name: '四级核心词汇',
    description: '大学英语四级考试大纲词汇，音标与释义来自墨墨背单词。',
    level: 'CET-4',
    order: 1
  },
  {
    _id: 'book_cet6',
    name: '六级核心词汇',
    description: '大学英语六级考试大纲词汇，音标与释义来自墨墨背单词。',
    level: 'CET-6',
    order: 2
  },
  {
    _id: 'book_kaoyan',
    name: '考研高频词汇',
    description: '考研英语大纲词汇，音标与释义来自墨墨背单词。',
    level: '考研',
    order: 3
  }
]

async function loadList(source) {
  fs.mkdirSync(CACHE_DIR, { recursive: true })
  const cachePath = path.join(CACHE_DIR, source.cache)
  if (!fs.existsSync(cachePath)) {
    console.log(`下载词表 ${source.url}`)
    const res = await fetch(source.url)
    if (!res.ok) throw new Error(`下载词表失败（HTTP ${res.status}）：${source.url}`)
    fs.writeFileSync(cachePath, Buffer.from(await res.arrayBuffer()))
  }
  return JSON.parse(fs.readFileSync(cachePath, 'utf8'))
}

function toLocalPhonetic(item) {
  const raw = String(item.ukphone || item.usphone || '').trim()
  if (!raw) return ''
  const inner = raw.replace(/^[[/]\s*/, '').replace(/\s*[\]/]$/, '').trim()
  return inner ? '/' + inner + '/' : ''
}

async function main() {
  const token = fs.readFileSync(TOKEN_FILE, 'utf8').trim()
  const allWords = readJson(WORDS_FILE)
  const books = readJson(BOOKS_FILE)

  // 补齐/更新词书元信息（新增六级、调整排序），其他词书保持原样
  BOOK_META.forEach((meta) => {
    const exist = books.find((b) => b._id === meta._id)
    if (exist) Object.assign(exist, meta)
    else books.push(Object.assign({}, meta))
  })
  books.sort((a, b) => (a.order || 0) - (b.order || 0))

  const built = {}

  for (const source of SOURCES) {
    const book = books.find((b) => b._id === source.bookId)
    if (!book) throw new Error(`词书不存在：${source.bookId}`)

    const list = await loadList(source)
    // 小写拼写 -> 词表条目，按词表顺序去重
    const catalog = new Map()
    list.forEach((item) => {
      const spelling = String(item.name || '').trim()
      if (!spelling) return
      const key = spelling.toLowerCase()
      if (!catalog.has(key)) catalog.set(key, item)
    })

    // 原有词条（保留 _id、order、例句）
    const existing = allWords
      .filter((w) => w.book_id === source.bookId)
      .sort((a, b) => (a.order || 0) - (b.order || 0))
    const existingKeys = new Set(existing.map((w) => String(w.word).toLowerCase()))
    const idPattern = new RegExp('^' + source.prefix + '_(\\d+)$')
    const existingSeqMax = existing.reduce((max, w) => {
      const m = idPattern.exec(w._id || '')
      return m ? Math.max(max, Number(m[1])) : max
    }, 0)
    const existingOrderMax = existing.reduce((max, w) => Math.max(max, w.order || 0), 0)

    // 待新增的单词，保持词表顺序
    const todo = []
    catalog.forEach((item, key) => {
      if (!existingKeys.has(key)) todo.push(item)
    })

    const { bySpelling } = await fetchVocabulary(
      token,
      todo.map((item) => item.name)
    )
    console.log(`  ${source.cache} 词表 ${catalog.size} 词，墨墨返回 ${bySpelling.size} 词`)

    let seq = existingSeqMax
    let order = existingOrderMax
    const added = []
    const fallback = []
    todo.forEach((item) => {
      const voc = bySpelling.get(String(item.name).toLowerCase())
      let entry
      if (voc) {
        const v = formatVoc(voc)
        entry = { word: v.word, phonetic: v.phonetic, meaning: v.meaning }
      } else {
        fallback.push(item.name)
        entry = {
          word: String(item.name).trim(),
          phonetic: toLocalPhonetic(item),
          meaning: (item.trans || []).join(' ')
        }
      }
      added.push({
        _id: `${source.prefix}_${String(++seq).padStart(2, '0')}`,
        book_id: source.bookId,
        word: entry.word,
        phonetic: entry.phonetic,
        meaning: entry.meaning,
        example: '',
        example_cn: '',
        order: ++order
      })
    })

    built[source.bookId] = existing.concat(added)
    console.log(
      `${book.name}：原有 ${existing.length} 词 + 新增 ${added.length} 词 = ${built[source.bookId].length} 词` +
        (fallback.length ? `（墨墨未收录 ${fallback.length} 个：${fallback.slice(0, 10).join(', ')}）` : '')
    )
  }

  // 其他词书的词条保持原样，再把各词书的词条按顺序拼上
  const ordered = allWords.filter((w) => !built[w.book_id])
  SOURCES.forEach((s) => built[s.bookId].forEach((w) => ordered.push(w)))

  writeWords(ordered)
  writeBooks(books)
  fs.writeFileSync(CLOUD_BUNDLE, JSON.stringify(ordered), 'utf8')
  fs.writeFileSync(CLOUD_BOOKS_BUNDLE, JSON.stringify(books), 'utf8')

  console.log(
    `已更新 words.init_data.json、db_init.json，并生成云对象词库数据 ${path.relative(ROOT, CLOUD_BUNDLE)} / books.data.json` +
      `（${(fs.statSync(CLOUD_BUNDLE).size / 1024).toFixed(0)} KB，共 ${ordered.length} 词）`
  )
}

main().catch((err) => {
  console.error(`\n错误：${err.message}`)
  process.exitCode = 1
})
