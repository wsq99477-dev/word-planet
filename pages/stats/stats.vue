<template>
  <view class="page">
    <view v-if="loading && !stats" class="loading-box">
      <text class="muted">正在加载学习统计...</text>
    </view>

    <template v-else-if="stats">
      <view class="summary-grid">
        <view class="summary-card">
          <text class="summary-num accent">{{ stats.summary.learned }}</text>
          <text class="summary-label">已学单词</text>
          <text class="summary-sub">累计新学 {{ stats.summary.new_total }} 次</text>
        </view>
        <view class="summary-card">
          <text class="summary-num">{{ stats.summary.mastered }}</text>
          <text class="summary-label">已掌握</text>
          <text class="summary-sub">记忆等级达到 Lv.5</text>
        </view>
        <view class="summary-card">
          <text class="summary-num">{{ stats.summary.streak }}</text>
          <text class="summary-label">连续打卡（天）</text>
          <text class="summary-sub">每天学习即可延续</text>
        </view>
        <view class="summary-card">
          <text class="summary-num">{{ stats.summary.accuracy }}%</text>
          <text class="summary-label">正确率</text>
          <text class="summary-sub">累计作答 {{ stats.summary.total_answers }} 次</text>
        </view>
      </view>

      <view class="card chart-card">
        <text class="card-title">最近 7 天学习量</text>
        <view class="chart">
          <view v-for="day in stats.week" :key="day.date" class="bar-item" :class="{ today: day.is_today }">
            <text class="bar-count">{{ day.count > 0 ? day.count : '' }}</text>
            <view class="bar-zone">
              <view class="bar" :style="{ height: barHeight(day.count) }"></view>
            </view>
            <text class="bar-label">{{ day.is_today ? '今天' : day.label }}</text>
          </view>
        </view>
        <text class="chart-tip">柱状图统计每天的新学与复习次数之和</text>
      </view>

      <view class="card book-card">
        <text class="card-title">词书进度</text>
        <view v-for="book in stats.books" :key="book._id" class="book-item">
          <view class="book-head">
            <text class="book-name">{{ book.name }}</text>
            <text class="book-count">{{ book.learned }} / {{ book.total }} 词</text>
          </view>
          <view class="progress-track">
            <view class="progress-bar" :style="{ width: percentOf(book) + '%' }"></view>
          </view>
          <view class="book-meta">
            <text>已学 {{ book.learned }} 词</text>
            <text>已掌握 {{ book.mastered }} 词</text>
          </view>
        </view>
      </view>
    </template>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api } from '../../common/api.js'

const loading = ref(true)
const stats = ref(null)

onShow(loadStats)

async function loadStats() {
  loading.value = true
  try {
    stats.value = await api.getStats()
  } catch (e) {
    uni.showToast({ title: e.message || '加载失败', icon: 'none' })
  } finally {
    loading.value = false
  }
}

function barHeight(count) {
  if (!stats.value || !stats.value.week) return '8rpx'
  let max = 1
  stats.value.week.forEach((d) => {
    if (d.count > max) max = d.count
  })
  const height = Math.max(8, Math.round((count / max) * 160))
  return height + 'rpx'
}

function percentOf(book) {
  if (!book.total) return 0
  return Math.round((book.learned / book.total) * 100)
}
</script>

<style scoped>
.loading-box {
  padding-top: 240rpx;
  text-align: center;
}

.summary-grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
}

.summary-card {
  width: 48.2%;
  margin-bottom: 20rpx;
  padding: 28rpx;
  border-radius: 24rpx;
  background-color: #FFFFFF;
  box-shadow: 0 6rpx 20rpx rgba(35, 50, 110, 0.05);
}

.summary-num {
  display: block;
  font-size: 48rpx;
  font-weight: 700;
  color: #1F2333;
}

.summary-num.accent {
  color: #4F6EF7;
}

.summary-label {
  display: block;
  margin-top: 6rpx;
  font-size: 26rpx;
  color: #6B7189;
}

.summary-sub {
  display: block;
  margin-top: 4rpx;
  font-size: 22rpx;
  color: #A0A6BC;
}

.chart-card {
  margin-top: 4rpx;
}

.chart {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  padding-top: 12rpx;
}

.bar-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.bar-count {
  height: 34rpx;
  line-height: 34rpx;
  font-size: 22rpx;
  color: #8A90A6;
}

.bar-zone {
  display: flex;
  align-items: flex-end;
  height: 180rpx;
}

.bar {
  width: 30rpx;
  border-radius: 15rpx 15rpx 6rpx 6rpx;
  background: linear-gradient(180deg, #8FA4FF 0%, #4F6EF7 100%);
}

.bar-item.today .bar {
  background: linear-gradient(180deg, #FFB65C 0%, #FF8A1F 100%);
}

.bar-label {
  margin-top: 14rpx;
  font-size: 22rpx;
  color: #8A90A6;
}

.bar-item.today .bar-label {
  color: #FF8A1F;
  font-weight: 600;
}

.chart-tip {
  display: block;
  margin-top: 24rpx;
  font-size: 22rpx;
  color: #A0A6BC;
}

.book-card {
  margin-top: 20rpx;
}

.book-item {
  margin-bottom: 32rpx;
}

.book-item:last-child {
  margin-bottom: 0;
}

.book-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16rpx;
}

.book-name {
  font-size: 30rpx;
  font-weight: 600;
}

.book-count {
  font-size: 24rpx;
  color: #8A90A6;
}

.book-meta {
  display: flex;
  justify-content: space-between;
  margin-top: 14rpx;
  font-size: 24rpx;
  color: #8A90A6;
}
</style>
