/**
 * 书面语规范检查（663 篇 docx 逐字符统计反推）。
 *
 * 这些不是「风格偏好」，是**字面错误**：语料里 0 次出现的写法，
 * 模型却经常用。原来的 reviewBrief 一条都拦不住，
 * 用户实测会话 85720eb7 全部命中（半角括号、数字混用、期号占位、审签人空缺）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { reviewBrief } from '../lib/index.js'

const base = {
  title: '西藏大学理学院举办第五届心理健康知识竞赛',
  issue: '第91期',
  year: '2026',
  author: '孙某某',
  auditor: '张某某',
  phone: '13800000000',
  org: '西藏大学理学院',
  blocks: [
    { type: 'p', text: '为普及心理健康知识，4月20日，西藏大学理学院于图书馆报告厅举办第五届心理健康知识竞赛。张某某同志出席，2026级全体学生参加。本次竞赛分初赛、复赛、决赛三个阶段，全院326名学生参加。' },
    { type: 'p', text: '4月22日，复赛以现场竞答方式展开，6支队伍晋级决赛。各队选手配合默契，比分交替上升。' },
    { type: 'p', text: '4月24日，决赛举行，评选出一等奖1个、二等奖2个、三等奖3个。' },
    { type: 'p', text: '此次竞赛增强了学生关注心理健康的意识，对营造积极健康的校园氛围起到促进作用。' },
  ],
}

const has = (warnings, re) => warnings.some((w) => re.test(w))

test('规范的简报不产生书面语告警', () => {
  const r = reviewBrief(base)
  const typo = r.warnings.filter((w) => /半角括号|数字风格混用|占位符|审签人是空的|直引号/u.test(w))
  assert.deepEqual(typo, [], '干净样本不该报书面语问题：' + typo.join(' / '))
})

test('半角括号：63 篇里 0 次，出现就报（含标题）', () => {
  const r = reviewBrief({ ...base, title: '…物理实验竞赛(创新)决赛并获佳绩' })
  assert.equal(has(r.warnings, /半角括号/u), true)
  // 正文里也要抓
  const r2 = reviewBrief({
    ...base,
    blocks: [{ type: 'p', text: '4月20日，学院举办竞赛(创新)决赛，全院326名学生参加。' }, ...base.blocks.slice(1)],
  })
  assert.equal(has(r2.warnings, /半角括号/u), true)
})

test('数字风格混用：同一量词两种写法都成片出现才报', () => {
  // 语料 63 篇里同量词混用 0 次 —— 每篇都自洽。
  // 阈值取「各自 ≥2 次」：单个「三个阶段」与「一等奖1个」并存是正常中文，不算混用。
  const r = reviewBrief({
    ...base,
    blocks: [
      base.blocks[0],
      { type: 'p', text: '4月22日，6支队伍晋级决赛，两支队伍获优秀组织奖。' },
      { type: 'p', text: '4月24日，4支队伍进入决赛，四支队伍全部获奖。' },
      base.blocks[3],
    ],
  })
  assert.equal(has(r.warnings, /数字风格混用/u), true)
})

test('单个中文量词与阿拉伯量词并存不算混用', () => {
  const r = reviewBrief({
    ...base,
    blocks: [
      base.blocks[0],
      { type: 'p', text: '4月22日，6支队伍晋级决赛，比赛分三个阶段进行。' },
      { type: 'p', text: '4月24日，决赛举行，评选出一等奖1个、二等奖2个。' },
      base.blocks[3],
    ],
  })
  assert.equal(has(r.warnings, /数字风格混用/u), false, '单个「三个阶段」不该被判成混用')
})

test('「每一支」「另一个」不是计数，不能触发混用告警', () => {
  const r = reviewBrief({
    ...base,
    blocks: [
      base.blocks[0],
      { type: 'p', text: '4月22日，复赛展开，6支队伍晋级决赛。每一支队伍都全力以赴，另一个赛场同步进行。' },
      base.blocks[2],
      base.blocks[3],
    ],
  })
  assert.equal(has(r.warnings, /数字风格混用/u), false, '「每一支」不该被当成计数')
})

test('期号占位符「第XX期」必须报', () => {
  const r = reviewBrief({ ...base, issue: '第XX期' })
  assert.equal(has(r.warnings, /占位符/u), true)
})

test('审签人为空必须报（63 篇填写率 100%）', () => {
  const r = reviewBrief({ ...base, auditor: '' })
  assert.equal(has(r.warnings, /审签人是空的/u), true)
})

test('直引号要报（语料 0 次，中文引号 145 处）', () => {
  const r = reviewBrief({
    ...base,
    blocks: [{ type: 'p', text: '4月20日，学院举办"心理健康"知识竞赛，全院326名学生参加。' }, ...base.blocks.slice(1)],
  })
  assert.equal(has(r.warnings, /直引号/u), true)
})

test('书名号内的破折号不算滥用（作品名的一部分）', () => {
  const r = reviewBrief({
    ...base,
    blocks: [
      base.blocks[0],
      { type: 'p', text: '4月22日，复赛展开。作品《汉藏双语智能物理实验系统——以单摆测量重力加速度为例》获一等奖，6支队伍晋级。' },
      base.blocks[2],
      base.blocks[3],
    ],
  })
  assert.equal(has(r.warnings, /破折号/u), false, '书名号内的题名不该被判成正文破折号')
})

test('正文里的注释式破折号仍然要报', () => {
  const r = reviewBrief({
    ...base,
    blocks: [
      base.blocks[0],
      { type: 'p', text: '4月22日，学院推行“三早”机制——早进课题、早进实验室，6支队伍晋级决赛。' },
      base.blocks[2],
      base.blocks[3],
    ],
  })
  assert.equal(has(r.warnings, /破折号/u), true)
})