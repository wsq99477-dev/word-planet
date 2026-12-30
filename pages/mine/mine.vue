<template>
  <view class="page">
    <view class="profile-card">
      <view class="avatar">{{ initial }}</view>
      <view class="profile-info">
        <text class="profile-name">{{ displayName }}</text>
        <text class="profile-username">@{{ username }}</text>
      </view>
    </view>

    <view class="card setting-card" v-if="user">
      <view class="row">
        <view>
          <text class="row-label">每日新词目标</text>
          <text class="row-hint">建议 15-30 个，目标范围 5-100</text>
        </view>
        <view class="stepper">
          <view class="step-btn" :class="{ disabled: user.daily_goal <= 5 || savingGoal }" @click="changeGoal(-5)">-</view>
          <text class="step-value">{{ user.daily_goal }}</text>
          <view class="step-btn" :class="{ disabled: user.daily_goal >= 100 || savingGoal }" @click="changeGoal(5)">+</view>
        </view>
      </view>
    </view>

    <view class="card setting-card" v-if="user">
      <text class="row-label">昵称</text>
      <view class="nickname-row">
        <input class="nickname-input" v-model="nickname" placeholder="输入新的昵称" maxlength="20" />
        <view class="save-btn" @click="saveNickname">{{ savingName ? '保存中' : '保存' }}</view>
      </view>
      <text class="row-hint">昵称长度为 1-20 个字，会显示在首页问候语中</text>
    </view>

    <view class="logout-btn" @click="logout">退出登录</view>

    <view class="about">
      <text>单词星球 v1.0.0</text>
      <text class="about-line">uni-app + uniCloud 实现 · 间隔重复记忆算法</text>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { api, clearAuth, saveAuth, getCachedUser } from '../../common/api.js'

const user = ref(null)
const nickname = ref('')
const savingName = ref(false)
const savingGoal = ref(false)

const displayName = computed(() => (user.value ? user.value.nickname || user.value.username : ''))
const username = computed(() => (user.value ? user.value.username : ''))
const initial = computed(() => {
  const name = displayName.value || 'W'
  return name.slice(0, 1).toUpperCase()
})

onShow(loadUser)

async function loadUser() {
  const cached = getCachedUser()
  if (cached) {
    user.value = cached
    nickname.value = cached.nickname || ''
  }
  try {
    const data = await api.me()
    user.value = data
    nickname.value = data.nickname || ''
    saveAuth('', data)
  } catch (e) {
    uni.showToast({ title: e.message || '加载失败', icon: 'none' })
  }
}

async function changeGoal(delta) {
  if (!user.value || savingGoal.value) return
  const next = Math.min(100, Math.max(5, (user.value.daily_goal || 20) + delta))
  if (next === user.value.daily_goal) return
  savingGoal.value = true
  try {
    const updated = await api.updateSettings({ daily_goal: next })
    user.value = updated
    saveAuth('', updated)
  } catch (e) {
    uni.showToast({ title: e.message || '保存失败', icon: 'none' })
  } finally {
    savingGoal.value = false
  }
}

async function saveNickname() {
  if (!user.value || savingName.value) return
  const name = nickname.value.trim()
  if (!name) {
    uni.showToast({ title: '昵称不能为空', icon: 'none' })
    return
  }
  if (name === user.value.nickname) {
    uni.showToast({ title: '昵称未修改', icon: 'none' })
    return
  }
  savingName.value = true
  try {
    const updated = await api.updateSettings({ nickname: name })
    user.value = updated
    saveAuth('', updated)
    uni.showToast({ title: '已保存', icon: 'success' })
  } catch (e) {
    uni.showToast({ title: e.message || '保存失败', icon: 'none' })
  } finally {
    savingName.value = false
  }
}

function logout() {
  uni.showModal({
    title: '退出登录',
    content: '确定要退出当前账号吗？学习数据仍会保存在云端。',
    success: (res) => {
      if (!res.confirm) return
      clearAuth()
      uni.reLaunch({ url: '/pages/login/login' })
    }
  })
}
</script>

<style scoped>
.profile-card {
  display: flex;
  align-items: center;
  padding: 36rpx 32rpx;
  border-radius: 28rpx;
  background: linear-gradient(135deg, #4F6EF7 0%, #7B5CFA 100%);
  box-shadow: 0 16rpx 36rpx rgba(79, 110, 247, 0.28);
  color: #FFFFFF;
}

.avatar {
  width: 112rpx;
  height: 112rpx;
  margin-right: 28rpx;
  border-radius: 56rpx;
  background-color: rgba(255, 255, 255, 0.22);
  font-size: 48rpx;
  font-weight: 700;
  line-height: 112rpx;
  text-align: center;
}

.profile-info {
  flex: 1;
  min-width: 0;
}

.profile-name {
  display: block;
  font-size: 38rpx;
  font-weight: 700;
}

.profile-username {
  display: block;
  margin-top: 6rpx;
  font-size: 24rpx;
  opacity: 0.8;
}

.setting-card {
  margin-top: 24rpx;
}

.row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.row-label {
  display: block;
  font-size: 30rpx;
  color: #1F2333;
}

.row-hint {
  display: block;
  margin-top: 8rpx;
  font-size: 22rpx;
  color: #A0A6BC;
}

.stepper {
  display: flex;
  align-items: center;
}

.step-btn {
  width: 64rpx;
  height: 64rpx;
  border-radius: 32rpx;
  background-color: #EEF2FF;
  color: #4F6EF7;
  font-size: 36rpx;
  font-weight: 600;
  line-height: 60rpx;
  text-align: center;
}

.step-btn.disabled {
  opacity: 0.4;
}

.step-value {
  width: 88rpx;
  font-size: 34rpx;
  font-weight: 700;
  text-align: center;
}

.nickname-row {
  display: flex;
  align-items: center;
  margin-top: 20rpx;
}

.nickname-input {
  flex: 1;
  height: 76rpx;
  margin-right: 16rpx;
  padding: 0 24rpx;
  border-radius: 16rpx;
  background-color: #F5F6FA;
  font-size: 28rpx;
}

.save-btn {
  height: 76rpx;
  padding: 0 32rpx;
  border-radius: 38rpx;
  background-color: #4F6EF7;
  color: #FFFFFF;
  font-size: 28rpx;
  font-weight: 600;
  line-height: 76rpx;
}

.logout-btn {
  height: 92rpx;
  line-height: 92rpx;
  margin-top: 40rpx;
  border-radius: 46rpx;
  background-color: #FFFFFF;
  box-shadow: 0 6rpx 20rpx rgba(35, 50, 110, 0.05);
  color: #E5484D;
  font-size: 30rpx;
  font-weight: 600;
  text-align: center;
}

.about {
  margin-top: 40rpx;
  font-size: 22rpx;
  line-height: 1.8;
  color: #A0A6BC;
  text-align: center;
}

.about-line {
  display: block;
}
</style>
