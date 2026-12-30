<script>
export default {
  onLaunch() {
    console.log('单词星球启动')
  }
}
</script>

<style>
page {
  background-color: #F5F6FA;
  color: #1F2333;
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Helvetica Neue', 'Microsoft YaHei', sans-serif;
  font-size: 28rpx;
  line-height: 1.5;
}

view,
text,
input,
button {
  box-sizing: border-box;
}

.page {
  padding: 24rpx 28rpx 48rpx;
}

.card {
  background-color: #FFFFFF;
  border-radius: 24rpx;
  padding: 28rpx;
  box-shadow: 0 6rpx 20rpx rgba(35, 50, 110, 0.05);
}

.card-title {
  display: block;
  margin-bottom: 20rpx;
  font-size: 30rpx;
  font-weight: 600;
  color: #1F2333;
}

.progress-track {
  height: 14rpx;
  border-radius: 999rpx;
  background-color: #EEF0F7;
  overflow: hidden;
}

.progress-track.light {
  background-color: rgba(255, 255, 255, 0.28);
}

.progress-bar {
  height: 100%;
  border-radius: 999rpx;
  background: linear-gradient(90deg, #6B8CFF 0%, #4F6EF7 100%);
  transition: width 0.25s ease;
}

.progress-bar.white {
  background: #FFFFFF;
}

.muted {
  color: #8A90A6;
}

button {
  margin: 0;
  padding: 0;
  background-color: transparent;
  font-size: 28rpx;
  line-height: 1.4;
}

button::after {
  border: none;
}

button[disabled] {
  opacity: 0.6;
}

.btn-primary {
  height: 92rpx;
  line-height: 92rpx;
  border-radius: 46rpx;
  background: linear-gradient(90deg, #4F6EF7 0%, #7B5CFA 100%);
  color: #FFFFFF;
  font-size: 32rpx;
  font-weight: 600;
  text-align: center;
}

.btn-ghost {
  height: 92rpx;
  line-height: 92rpx;
  margin-top: 20rpx;
  border-radius: 46rpx;
  border: 2rpx solid #D7DEFF;
  background-color: #FFFFFF;
  color: #4F6EF7;
  font-size: 32rpx;
  font-weight: 600;
  text-align: center;
}
</style>
