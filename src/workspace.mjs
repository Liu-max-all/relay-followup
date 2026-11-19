import { parseDeadline, taskDeadline, todayInShanghai } from './deadlines.mjs';

export const storageKey = 'relay-followup-workspace-v1';
export const projectColors = ['violet', 'blue', 'peach', 'mint', 'pink'];

export const sampleText = `【官网改版周会】
小李周五前发首页初稿。
王宁负责补齐登录表单的校验文案，月底前完成。
待办：整理上线检查清单，负责人和截止时间待定。
下次会议时间另行通知。`;

export function initialWorkspace() {
  const referenceDate = todayInShanghai();
  return {
    projects: [
      { id: 'website', name: '官网改版', color: 'violet' },
      { id: 'mobile', name: '移动端迭代', color: 'blue' },
      { id: 'campaign', name: '品牌活动', color: 'peach' },
    ],
    tasks: [
      { id: 'sample-1', title: '确认首页信息架构', projectId: 'website', owner: '林屿', due: '周四前', done: false },
      { id: 'sample-2', title: '整理移动端走查反馈', projectId: 'mobile', owner: '王宁', due: '周五前', done: false },
      { id: 'sample-3', title: '收集活动合作方素材', projectId: 'campaign', owner: '许言', due: '', done: false },
      { id: 'sample-4', title: '校对产品介绍页文案', projectId: 'website', owner: '', due: '下周一前', done: false },
      { id: 'sample-5', title: '同步测试包给体验组', projectId: 'mobile', owner: '周遥', due: '今天', done: false },
      { id: 'sample-6', title: '输出品牌活动视觉方向', projectId: 'campaign', owner: '陈安', due: '周三前', done: true },
      { id: 'sample-7', title: '汇总竞品首页截图', projectId: 'website', owner: '小李', due: '周二前', done: true },
    ].map((task) => ({ ...task, dueDate: parseDeadline(task.due, referenceDate) })),
    imports: [],
  };
}

export function readStoredWorkspace() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(stored?.projects) && stored.projects.length && Array.isArray(stored.tasks) && Array.isArray(stored.imports)) {
      return stored;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadWorkspace() {
  return readStoredWorkspace() ?? initialWorkspace();
}

export const needsReview = (task) => !task.done && (!task.owner || !taskDeadline(task));

export function formatImportedAt(value) {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value));
}
