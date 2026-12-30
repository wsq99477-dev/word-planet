<template>
  <view class="page home-page">
    <view class="header">
      <text class="hello">{{ greeting }}，{{ nickname }}</text>
      <text class="sub">坚持每天一点点，词汇量悄悄增长</text>
    </view>

    <view v-if="loading && !home" class="card loading-card">
      <text class="muted">加载中...</text>
    </view>

    <template v-else-if="home">
      <view class="hero-card">
        <view class="hero-top">
          <view class="hero-book-info">
            <text class="hero-label">当前词书</text>
            <text class="hero-book">{{ bookName }}</text>
          </view>
          <view class="hero-book-btn" @click="goWordbook">切换</view>
        </view>
        <view class="hero-progress">
          <view class="hero-progress-head">
            <text>今日新词进度</text>
            <text>{{ home.today.new_count }} / {{ home.daily_goal }}</text>
          </view>
          <view class="progress-track light">
            <view class="progress-bar white" :style="{ width: progressPercent + '%' }"></view>
          </view>
        </view>
        <view class="hero-streak">
          <text class="streak-num">{{ home.streak }}</text>
          <text class="streak-label">天连续打卡</text>
        </view>
      </view>

      <view class="action-grid">
        <view class="action-card" :class="{ disabled: home.new_remaining <= 0 }" @click="goStudy('new')">
          <text class="action-tag">NEW</text>
          <text class="action-title">学习新词</text>
          <text class="action-desc">{{ newDesc }}</text>
          <view class="action-btn">开始学习</view>
        </view>
        <view class="action-card review" :class="{ disabled: home.due_count <= 0 }" @click="goStudy('review')">
          <text class="action-tag">REVIEW</text>
          <text class="action-title">复习巩固</text>
          <text class="action-desc">{{ reviewDesc }}</text>
          <view class="action-btn">开始复习</view>
        </view>
      </view>

      <view class="card today-card">
        <text class="card-title">今日概览</text>
        <view class="today-row">
          <view class="today-item">
            <text class="today-num">{{ home.today.new_count }}</text>
            <text class="today-label">新学</text>
          </view>
          <view class="today-item">
            <text class="today-num">{{ home.today.review_count }}</text>
            <text class="today-label">复习</text>
          </view>
          <view class="today-item">
            <text class="today-num">{{ home.today.correct_count }}</text>
            <text class="today-label">答对</text>
          </view>
          <view class="today-item">
            <text class="today-num">{{ home.today.wrong_count }}</text>
            <text class="today-label">答错</text>
          </view>
        </view>
      </view>
    </template>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api, getToken, saveAuth } from '../../common/api.js'

const loading = ref(true)
const home = ref(null)

const nickname = computed(() => {
  if (home.value && home.value.user) return home.value.user.nickname || home.value.user.username
  return '同学'
})

const bookName = computed(() => {
  if (home.value && home.value.book) return home.value.book.name
  return '暂未选择词书'
})

const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 12) return '早上好'
  if (h < 18) return '下午好'
  return '晚上好'
})

const progressPercent = computed(() => {
  if (!home.value) return 0
  const goal = home.value.daily_goal || 20
  const done = home.value.today.new_count || 0
  return Math.min(100, Math.round((done / goal) * 100))
})

const newDesc = computed(() => {
  if (!home.value) return ''
  if (home.value.new_remaining > 0) return '今日还可学 ' + home.value.new_remaining + ' 个新词'
  if (!home.value.book) return '请先在词库中选择一本词书'
  if (home.value.today.new_count >= home.value.daily_goal) return '今日新词目标已完成，明天再来'
  return '当前词书的新词已全部学完'
})

const reviewDesc = computed(() => {
  if (!home.value) return ''
  if (home.value.due_count > 0) return '有 ' + home.value.due_count + ' 个单词待复习'
  return '暂无待复习单词，先去学点新词吧'
})

onShow(loadHome)

async function loadHome() {
  if (!getToken()) {
    uni.reLaunch({ url: '/pages/login/login' })
    return
  }
  loading.value = true
  try {
    const data = await api.getHome()
    home.value = data
    saveAuth('', data.user)
  } catch (e) {
    uni.showToast({ title: e.message || '加载失败', icon: 'none' })
  } finally {
    loading.value = false
  }
}

function goWordbook() {
  uni.switchTab({ url: '/pages/wordbook/wordbook' })
}

function goStudy(mode) {
  if (!home.value) return
  if (mode === 'new' && home.value.new_remaining <= 0) {
    uni.showToast({ title: '暂无新词可学', icon: 'none' })
    return
  }
  if (mode === 'review' && home.value.due_count <= 0) {
    uni.showToast({ title: '暂无需要复习的单词', icon: 'none' })
    return
  }
  uni.navigateTo({ url: '/pages/study/study?mode=' + mode })
}
</script>

<style scoped>
.page {
  padding-top: 32rpx;
}

.header {
  padding: 8rpx 8rpx 28rpx;
}

.hello {
  display: block;
  font-size: 44rpx;
  font-weight: 700;
  color: #1F2333;
}

.sub {
  display: block;
  margin-top: 8rpx;
  font-size: 26rpx;
  color: #8A90A6;
}

.loading-card {
  padding: 80rpx 0;
  text-align: center;
}

.hero-card {
  position: relative;
  overflow: hidden;
  padding: 32rpx;
  border-radius: 28rpx;
  background: linear-gradient(135deg, #4F6EF7 0%, #7B5CFA 100%);
  box-shadow: 0 16rpx 36rpx rgba(79, 110, 247, 0.28);
  color: #FFFFFF;
}

.hero-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.hero-book-info {
  flex: 1;
  min-width: 0;
  margin-right: 20rpx;
}

.hero-label {
  display: block;
  font-size: 24rpx;
  opacity: 0.8;
}

.hero-book {
  display: block;
  margin-top: 8rpx;
  font-size: 40rpx;
  font-weight: 700;
}

.hero-book-btn {
  padding: 10rpx 24rpx;
  border-radius: 999rpx;
  background-color: rgba(255, 255, 255, 0.2);
  font-size: 24rpx;
}

.hero-progress {
  margin-top: 32rpx;
}

.hero-progress-head {
  display: flex;
  justify-content: space-between;
  margin-bottom: 12rpx;
  font-size: 24rpx;
}

.hero-streak {
  display: flex;
  align-items: baseline;
  margin-top: 28rpx;
}

.streak-num {
  margin-right: 8rpx;
  font-size: 56rpx;
  font-weight: 700;
}

.streak-label {
  font-size: 24rpx;
  opacity: 0.85;
}

.action-grid {
  display: flex;
  justify-content: space-between;
  margin-top: 24rpx;
}

.action-card {
  width: 48.2%;
  padding: 28rpx 24rpx;
  border-radius: 24rpx;
  background-color: #FFFFFF;
  box-shadow: 0 6rpx 20rpx rgba(35, 50, 110, 0.05);
}

.action-card.disabled {
  opacity: 0.55;
}

.action-tag {
  display: inline-block;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background-color: #EEF2FF;
  color: #4F6EF7;
  font-size: 20rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
}

.action-card.review .action-tag {
  background-color: #FFF4E5;
  color: #F08A24;
}

.action-title {
  display: block;
  margin-top: 18rpx;
  font-size: 34rpx;
  font-weight: 700;
}

.action-desc {
  display: block;
  min-height: 72rpx;
  margin-top: 8rpx;
  font-size: 24rpx;
  line-height: 1.5;
  color: #8A90A6;
}

.action-btn {
  height: 64rpx;
  line-height: 64rpx;
  margin-top: 16rpx;
  border-radius: 32rpx;
  background-color: #4F6EF7;
  color: #FFFFFF;
  font-size: 26rpx;
  font-weight: 600;
  text-align: center;
}

.action-card.review .action-btn {
  background-color: #FF9B3D;
}

.today-card {
  margin-top: 24rpx;
}

.today-row {
  display: flex;
}

.today-item {
  flex: 1;
  text-align: center;
}

.today-num {
  display: block;
  font-size: 40rpx;
  font-weight: 700;
  color: #1F2333;
}

.today-label {
  display: block;
  margin-top: 4rpx;
  font-size: 24rpx;
  color: #8A90A6;
}
</style>
