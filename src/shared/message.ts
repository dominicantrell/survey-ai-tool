import type {
  BackgroundResponse,
  ContentToPanelResponse,
  PanelToBackgroundMessage,
  PanelToContentMessage
} from '../types';

export async function sendToActiveTab(
  message: PanelToContentMessage
): Promise<ContentToPanelResponse> {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const activeTab = tabs[0];

    if (!activeTab?.id) {
      return {
        ok: false,
        type: message.type,
        error: '未找到当前活动标签页'
      };
    }

    return await chrome.tabs.sendMessage(activeTab.id, message);
  } catch (error) {
    const messageText =
      error instanceof Error ? error.message : '无法连接到问卷页面，请刷新页面后重试';

    return {
      ok: false,
      type: message.type,
      error:
        messageText.includes('Receiving end does not exist') ||
        messageText.includes('Could not establish connection')
          ? '当前页面尚未连接到扩展，请先刷新问卷页面；如果刚安装或更新过插件，请重新打开插件后再点击识别'
          : messageText
    };
  }
}

export async function sendToBackground(
  message: PanelToBackgroundMessage
): Promise<BackgroundResponse> {
  try {
    return await chrome.runtime.sendMessage(message);
  } catch (error) {
    return {
      ok: false,
      type: message.type,
      error: error instanceof Error ? error.message : '后台服务连接失败'
    };
  }
}
