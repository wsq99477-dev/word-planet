<template>
  <view class="page">
    <view class="tip-card">
      <text>选择一本词书开始学习。每本词书的学习进度分别记录，复习时会把各词书到期的单词一起找出。</text>
    </view>

    <view v-if="bookCount || wordCount" class="library-stats">
      <text class="stats-main">共 {{ bookCount }} 本词书 · {{ wordCount }} 个单词</text>
      <text class="stats-sub">{{ wordCount ? '词书目录与单词音标、释义来自墨墨背单词' : '尚未导入词库，请在 HBuilderX 运行云对象 importWords' }}</text>
    </view>

    <view v-if="loading && !books.length" class="empty">
      <text class="muted">正在加载词库...</text>
    </view>

    <view v-else-if="!books.length" class="empty">
      <text class="muted">暂无词书，请先在 uniCloud 中运行 db_init.json 初始化数据</text>
    </view>

    <view v-else>
      <view
        v-for="book in books"
        :key="book._id"
        class="book-card"
        :class="{ current: book.is_current }"
        @click="chooseBook(book)"
      >
        <view class="book-head">
          <text class="book-name">{{ book.name }}</text>
          <text v-if="book.is_current" class="badge">当前词书</text>
          <text v-else class="book-level">{{ book.level }}</text>
        </view>
        <text class="book-desc">{{ book.description }}</text>

        <view class="book-progress">
          <view class="book-progress-head">
            <text>学习进度</text>
            <text>{{ book.learned }} / {{ book.total }} 词</text>
          </view>
          <view class="progress-track">
            <view class="progress-bar" :style="{ width: percentOf(book) + '%' }"></view>
          </view>
        </view>

        <view class="book-meta">
          <text>已学 {{ book.learned }} 词</text>
          <text>已掌握 {{ book.mastered }} 词</text>
          <text>{{ percentOf(book) }}%</text>
        </view>

        <view class="book-action">{{ book.is_current ? '正在学习这本词书' : '设为当前词书' }}</view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api } from '../../common/api.js'

const loading = ref(true)
const books = ref([])
const bookCount = ref(0)
const wordCount = ref(0)

onShow(loadBooks)

async function loadBooks() {
  loading.value = true
  try {
    const res = await api.getBooks()
    const payload = Array.isArray(res) ? { list: res } : res || {}
    books.value = payload.list || []
    bookCount.value = payload.book_count || books.value.length
    wordCount.value = payload.word_count || books.value.reduce((sum, b) => sum + (b.total || 0), 0)
  } catch (e) {
    uni.showToast({ title: e.message || '加载失败', icon: 'none' })
  } finally {
    loading.value = false
  }
}

function percentOf(book) {
  if (!book.total) return 0
  return Math.round((book.learned / book.total) * 100)
}

function chooseBook(book) {
  if (book.is_current) {
    uni.showToast({ title: '当前已在使用这本词书', icon: 'none' })
    return
  }
  uni.showModal({
    title: '切换词书',
    content: '确定将「' + book.name + '」设为当前词书吗？各词书的学习进度会分别保留。',
    success: (res) => {
      if (!res.confirm) return
      switchBook(book)
    }
  })
}

async function switchBook(book) {
  try {
    await api.setCurrentBook(book._id)
    uni.showToast({ title: '已切换为当前词书', icon: 'success' })
    loadBooks()
  } catch (e) {
    uni.showToast({ title: e.message || '切换失败', icon: 'none' })
  }
}
</script>

<style scoped>
.tip-card {
  padding: 22rpx 26rpx;
  border-radius: 20rpx;
  background-color: #EEF2FF;
  color: #4457B8;
  font-size: 24rpx;
  line-height: 1.6;
}

.library-stats {
  margin-top: 20rpx;
  padding: 4rpx 8rpx;
  display: flex;
  flex-direction: column;
}

.stats-main {
  font-size: 28rpx;
  font-weight: 600;
  color: #2E3350;
}

.stats-sub {
  margin-top: 6rpx;
  font-size: 22rpx;
  color: #8A90A6;
}

.empty {
  padding: 160rpx 40rpx;
  text-align: center;
}

.book-card {
  margin-top: 24rpx;
  padding: 30rpx 28rpx;
  border-radius: 24rpx;
  border: 2rpx solid transparent;
  background-color: #FFFFFF;
  box-shadow: 0 6rpx 20rpx rgba(35, 50, 110, 0.05);
}

.book-card.current {
  border-color: #4F6EF7;
}

.book-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.book-name {
  flex: 1;
  margin-right: 16rpx;
  font-size: 34rpx;
  font-weight: 700;
}

.badge {
  padding: 6rpx 18rpx;
  border-radius: 999rpx;
  background-color: #EEF2FF;
  color: #4F6EF7;
  font-size: 22rpx;
  font-weight: 600;
}

.book-level {
  padding: 6rpx 18rpx;
  border-radius: 999rpx;
  background-color: #F1F3F8;
  color: #8A90A6;
  font-size: 22rpx;
}

.book-desc {
  display: block;
  margin-top: 12rpx;
  font-size: 26rpx;
  line-height: 1.6;
  color: #6B7189;
}

.book-progress {
  margin-top: 26rpx;
}

.book-progress-head {
  display: flex;
  justify-content: space-between;
  margin-bottom: 12rpx;
  font-size: 24rpx;
  color: #8A90A6;
}

.book-meta {
  display: flex;
  justify-content: space-between;
  margin-top: 16rpx;
  font-size: 24rpx;
  color: #8A90A6;
}

.book-action {
  height: 72rpx;
  line-height: 72rpx;
  margin-top: 22rpx;
  border-radius: 36rpx;
  background-color: #EEF2FF;
  color: #4F6EF7;
  font-size: 28rpx;
  font-weight: 600;
  text-align: center;
}

.book-card.current .book-action {
  background-color: #F4F5F9;
  color: #A0A6BC;
}
</style>
