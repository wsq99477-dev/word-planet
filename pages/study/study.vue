<template>
  <view class="study-page">
    <view v-if="loading" class="center-box">
      <text class="muted">正在准备单词...</text>
    </view>

    <view v-else-if="!list.length" class="center-box">
      <view class="empty-icon">A</view>
      <text class="empty-title">{{ emptyMessage }}</text>
      <button class="btn-primary empty-btn" @click="goHome">返回首页</button>
    </view>

    <view v-else-if="finished" class="result-box">
      <text class="result-title">{{ mode === 'new' ? '本组新词完成' : '本轮复习完成' }}</text>
      <view class="result-stats">
        <view class="result-item">
          <text class="result-num">{{ summary.correct }}</text>
          <text class="result-label">认识</text>
        </view>
        <view class="result-item">
          <text class="result-num wrong-num">{{ summary.wrong }}</text>
          <text class="result-label">不认识</text>
        </view>
        <view class="result-item">
          <text class="result-num">{{ accuracy }}%</text>
          <text class="result-label">正确率</text>
        </view>
      </view>
      <text class="result-tip">不认识的单词已重新加入待复习队列，记得及时巩固</text>
      <button class="btn-primary" @click="reload">再学一组</button>
      <button class="btn-ghost" @click="goHome">返回首页</button>
    </view>

    <view v-else class="study-body">
      <view class="top-bar">
        <text class="top-mode">{{ mode === 'new' ? '学习新词' : '复习巩固' }}</text>
        <text class="top-count">{{ index + 1 }} / {{ list.length }}</text>
      </view>
      <view class="progress-track">
        <view class="progress-bar" :style="{ width: progressPercent + '%' }"></view>
      </view>

      <view class="word-card" :class="{ revealed: revealed }" @click="reveal">
        <view class="word-tags">
          <text class="tag" :class="current.is_new ? 'tag-new' : 'tag-review'">{{ current.is_new ? '新词' : '复习' }}</text>
          <text v-if="!current.is_new" class="tag tag-level">Lv.{{ current.level }}</text>
        </view>
        <text class="word-text">{{ current.word }}</text>
        <text class="phonetic">{{ current.phonetic }}</text>

        <view v-if="!revealed" class="reveal-hint">
          <text>想一想它的意思，点击卡片查看释义</text>
        </view>
        <view v-else class="word-detail">
          <view class="divider"></view>
          <text class="meaning">{{ current.meaning }}</text>
          <text v-if="current.example" class="example">{{ current.example }}</text>
          <text v-if="current.example_cn" class="example-cn">{{ current.example_cn }}</text>
        </view>
      </view>

      <view class="answer-area">
        <view v-if="!revealed" class="answer-placeholder">查看释义后再作答</view>
        <view v-else class="answer-btns">
          <button class="btn-wrong" :disabled="submitting" @click.stop="answer(false)">不认识</button>
          <button class="btn-right" :disabled="submitting" @click.stop="answer(true)">认识</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { api } from '../../common/api.js'

const mode = ref('new')
const loading = ref(true)
const submitting = ref(false)
const list = ref([])
const index = ref(0)
const revealed = ref(false)
const finished = ref(false)
const emptyMessage = ref('暂无学习内容')
const summary = reactive({ correct: 0, wrong: 0 })

const current = computed(() => list.value[index.value] || {})

const accuracy = computed(() => {
  const total = summary.correct + summary.wrong
  return total ? Math.round((summary.correct / total) * 100) : 0
})

const progressPercent = computed(() => {
  if (!list.value.length) return 0
  return Math.round(((index.value + 1) / list.value.length) * 100)
})

onLoad((query) => {
  mode.value = query && query.mode === 'review' ? 'review' : 'new'
  reload()
})

async function reload() {
  loading.value = true
  finished.value = false
  index.value = 0
  revealed.value = false
  summary.correct = 0
  summary.wrong = 0
  try {
    const data = await api.getStudyQueue(mode.value)
    list.value = (data && data.list) || []
    emptyMessage.value = (data && data.message) || '暂无学习内容'
  } catch (e) {
    list.value = []
    emptyMessage.value = e.message || '加载失败'
  } finally {
    loading.value = false
  }
}

function reveal() {
  revealed.value = true
}

async function answer(correct) {
  if (submitting.value) return
  const word = current.value
  if (!word || !word._id) return
  submitting.value = true
  try {
    await api.submitAnswer({ wordId: word._id, correct })
    if (correct) summary.correct += 1
    else summary.wrong += 1
    if (index.value + 1 >= list.value.length) {
      finished.value = true
    } else {
      index.value += 1
      revealed.value = false
    }
  } catch (e) {
    uni.showToast({ title: e.message || '提交失败', icon: 'none' })
  } finally {
    submitting.value = false
  }
}

function goHome() {
  uni.switchTab({ url: '/pages/index/index' })
}
</script>

<style scoped>
.study-page {
  min-height: 100vh;
  padding: 28rpx 32rpx 60rpx;
}

.center-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 200rpx;
}

.empty-icon {
  width: 120rpx;
  height: 120rpx;
  margin-bottom: 32rpx;
  border-radius: 60rpx;
  background-color: #EEF2FF;
  color: #4F6EF7;
  font-size: 52rpx;
  font-weight: 700;
  line-height: 120rpx;
  text-align: center;
}

.empty-title {
  margin-bottom: 48rpx;
  padding: 0 32rpx;
  font-size: 32rpx;
  color: #4A5068;
  text-align: center;
}

.empty-btn {
  width: 360rpx;
}

.top-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20rpx;
  padding: 0 8rpx;
}

.top-mode {
  font-size: 30rpx;
  font-weight: 600;
}

.top-count {
  font-size: 26rpx;
  color: #8A90A6;
}

.word-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-height: 560rpx;
  margin-top: 32rpx;
  padding: 40rpx 36rpx;
  border-radius: 32rpx;
  background-color: #FFFFFF;
  box-shadow: 0 16rpx 40rpx rgba(35, 50, 110, 0.08);
}

.word-card.revealed {
  align-items: stretch;
}

.word-tags {
  align-self: flex-start;
  display: flex;
  margin-bottom: 36rpx;
}

.tag {
  margin-right: 12rpx;
  padding: 6rpx 18rpx;
  border-radius: 999rpx;
  font-size: 22rpx;
  font-weight: 600;
}

.tag-new {
  background-color: #EEF2FF;
  color: #4F6EF7;
}

.tag-review {
  background-color: #FFF4E5;
  color: #F08A24;
}

.tag-level {
  background-color: #F1F3F8;
  color: #6B7280;
}

.word-text {
  font-size: 76rpx;
  font-weight: 700;
  color: #1F2333;
  text-align: center;
  word-break: break-all;
}

.phonetic {
  margin-top: 16rpx;
  font-size: 30rpx;
  color: #8A90A6;
}

.reveal-hint {
  margin-top: 80rpx;
  font-size: 26rpx;
  color: #A0A6BC;
  text-align: center;
}

.word-detail {
  margin-top: 40rpx;
}

.divider {
  height: 2rpx;
  margin-bottom: 32rpx;
  background-color: #EEF0F7;
}

.meaning {
  display: block;
  font-size: 36rpx;
  font-weight: 600;
  line-height: 1.6;
  color: #1F2333;
}

.example {
  display: block;
  margin-top: 28rpx;
  font-size: 30rpx;
  line-height: 1.6;
  color: #3D4358;
}

.example-cn {
  display: block;
  margin-top: 10rpx;
  font-size: 26rpx;
  line-height: 1.6;
  color: #8A90A6;
}

.answer-area {
  margin-top: 40rpx;
}

.answer-placeholder {
  height: 92rpx;
  line-height: 92rpx;
  font-size: 26rpx;
  color: #A0A6BC;
  text-align: center;
}

.answer-btns {
  display: flex;
  justify-content: space-between;
}

.btn-wrong {
  width: 48%;
  height: 96rpx;
  line-height: 96rpx;
  border-radius: 48rpx;
  background-color: #FFF1F0;
  color: #E5484D;
  font-size: 32rpx;
  font-weight: 600;
  text-align: center;
}

.btn-right {
  width: 48%;
  height: 96rpx;
  line-height: 96rpx;
  border-radius: 48rpx;
  background: linear-gradient(90deg, #4F6EF7 0%, #7B5CFA 100%);
  color: #FFFFFF;
  font-size: 32rpx;
  font-weight: 600;
  text-align: center;
}

.result-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-top: 100rpx;
  padding: 56rpx 36rpx;
  border-radius: 32rpx;
  background-color: #FFFFFF;
  box-shadow: 0 16rpx 40rpx rgba(35, 50, 110, 0.08);
}

.result-title {
  font-size: 40rpx;
  font-weight: 700;
}

.result-stats {
  display: flex;
  width: 100%;
  margin-top: 44rpx;
}

.result-item {
  flex: 1;
  text-align: center;
}

.result-num {
  display: block;
  font-size: 52rpx;
  font-weight: 700;
  color: #4F6EF7;
}

.wrong-num {
  color: #E5484D;
}

.result-label {
  display: block;
  margin-top: 6rpx;
  font-size: 24rpx;
  color: #8A90A6;
}

.result-tip {
  margin-top: 36rpx;
  margin-bottom: 44rpx;
  padding: 0 16rpx;
  font-size: 24rpx;
  line-height: 1.6;
  color: #A0A6BC;
  text-align: center;
}

.result-box .btn-primary,
.result-box .btn-ghost {
  width: 100%;
}
</style>
