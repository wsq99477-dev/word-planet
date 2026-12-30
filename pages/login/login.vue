<template>
  <view class="login-page">
    <view class="brand">
      <view class="logo">W</view>
      <text class="app-name">单词星球</text>
      <text class="slogan">每天一点，把单词牢牢记住</text>
    </view>

    <view class="card form-card">
      <view class="tabs">
        <view class="tab" :class="{ active: mode === 'login' }" @click="switchMode('login')">登录</view>
        <view class="tab" :class="{ active: mode === 'register' }" @click="switchMode('register')">注册</view>
      </view>

      <view class="field">
        <text class="label">用户名</text>
        <input class="input" v-model="form.username" placeholder="3-20 位字母、数字或下划线" maxlength="20" />
      </view>
      <view class="field">
        <text class="label">密码</text>
        <input class="input" v-model="form.password" password placeholder="至少 6 位" maxlength="32" />
      </view>
      <view class="field" v-if="mode === 'register'">
        <text class="label">昵称（选填）</text>
        <input class="input" v-model="form.nickname" placeholder="不填默认使用用户名" maxlength="20" />
      </view>

      <button class="submit-btn" :loading="submitting" :disabled="submitting" @click="submit">
        {{ mode === 'login' ? '登录' : '注册并登录' }}
      </button>
      <text class="tip">首次使用请先注册。学习数据保存在 uniCloud 云端，换设备登录不会丢失。</text>
    </view>
  </view>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { api, saveAuth } from '../../common/api.js'

const mode = ref('login')
const submitting = ref(false)
const form = reactive({ username: '', password: '', nickname: '' })

function switchMode(m) {
  mode.value = m
  if (m === 'login') form.nickname = ''
}

async function submit() {
  const username = form.username.trim()
  const password = form.password
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
    uni.showToast({ title: '用户名需为 3-20 位字母、数字或下划线', icon: 'none' })
    return
  }
  if (password.length < 6) {
    uni.showToast({ title: '密码至少 6 位', icon: 'none' })
    return
  }
  submitting.value = true
  try {
    const payload = { username, password }
    if (mode.value === 'register') payload.nickname = form.nickname.trim()
    const data = mode.value === 'login' ? await api.login(payload) : await api.register(payload)
    saveAuth(data.token, data.user)
    uni.showToast({ title: mode.value === 'login' ? '登录成功' : '注册成功', icon: 'success' })
    setTimeout(() => {
      uni.switchTab({ url: '/pages/index/index' })
    }, 400)
  } catch (e) {
    uni.showToast({ title: e.message || '操作失败', icon: 'none' })
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.login-page {
  min-height: 100vh;
  padding: 120rpx 48rpx 80rpx;
  background: linear-gradient(165deg, #E4E9FF 0%, #F5F6FA 48%);
}

.brand {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 64rpx;
}

.logo {
  width: 132rpx;
  height: 132rpx;
  border-radius: 40rpx;
  background: linear-gradient(135deg, #4F6EF7 0%, #7B5CFA 100%);
  box-shadow: 0 18rpx 36rpx rgba(79, 110, 247, 0.3);
  color: #FFFFFF;
  font-size: 72rpx;
  font-weight: 700;
  text-align: center;
  line-height: 132rpx;
}

.app-name {
  margin-top: 28rpx;
  font-size: 48rpx;
  font-weight: 700;
  color: #1F2333;
}

.slogan {
  margin-top: 10rpx;
  font-size: 26rpx;
  color: #8A90A6;
}

.form-card {
  padding: 36rpx 32rpx 40rpx;
  border-radius: 32rpx;
}

.tabs {
  display: flex;
  margin-bottom: 36rpx;
  padding: 8rpx;
  border-radius: 999rpx;
  background-color: #F1F3F9;
}

.tab {
  flex: 1;
  height: 72rpx;
  line-height: 72rpx;
  text-align: center;
  border-radius: 999rpx;
  font-size: 30rpx;
  color: #8A90A6;
}

.tab.active {
  background-color: #FFFFFF;
  color: #4F6EF7;
  font-weight: 700;
  box-shadow: 0 4rpx 12rpx rgba(79, 110, 247, 0.15);
}

.field {
  margin-bottom: 28rpx;
}

.label {
  display: block;
  margin-bottom: 12rpx;
  font-size: 26rpx;
  color: #6B7189;
}

.input {
  height: 88rpx;
  padding: 0 26rpx;
  border-radius: 20rpx;
  background-color: #F5F6FA;
  font-size: 30rpx;
  color: #1F2333;
}

.submit-btn {
  height: 92rpx;
  line-height: 92rpx;
  margin-top: 12rpx;
  border-radius: 46rpx;
  background: linear-gradient(90deg, #4F6EF7 0%, #7B5CFA 100%);
  color: #FFFFFF;
  font-size: 32rpx;
  font-weight: 600;
  text-align: center;
}

.tip {
  display: block;
  margin-top: 24rpx;
  font-size: 22rpx;
  line-height: 1.7;
  color: #A0A6BC;
  text-align: center;
}
</style>
