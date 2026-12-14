/** Synthetic examples are held on a frozen exhibition clock. Never used as an API fallback. */
export function examples() {
 const observedAt='2026-05-01T14:30:00.000Z', stamp=n=>new Date(Date.parse(observedAt)-n*1000).toISOString()
 const by=(name,role='',requested='',confirmed='',age=900)=>({name,role,requested,confirmed,proof:confirmed?{source:'service',at:stamp(age)}:null})
 const s=(id,name,phase,actor,n,note='',depends=[],attempt=1)=>({id,name,phase,actor,updatedAt:stamp(n),note,depends,attempt})
 const r=(id,name,state,rate,age,used=null)=>({id,name,state,rate,used,unit:'CU',at:stamp(age),source:'service',mustRelease:true})
 const proof=(id,label,detail,n,source='storage')=>({id,label,detail,at:stamp(n),source})
 const q=by('松针','资料整理','Astra · xhigh','Astra · xhigh',3300),m=by('栗子','批处理','Astra · Max','Astra · Max',3420),j=by('南风','独立复核','Astra · xhigh'),v=by('青禾','检索','Astra · xhigh'),g=by('砚台','交互开发','Astra · Persistent','Astra · Persistent',2600),c=by('纸船','校对','Astra · xhigh','Astra · xhigh',3900),z=by('木叶','构建与测试','Astra · Max','Astra · Max',4300)
 const tasks=[
  {id:'audio',title:'晨间听读 · 自然科学',group:'语音制作',phase:'running',source:'monitor',updatedAt:stamp(18),actor:m,attempt:2,
   note:'从第 32 段恢复，正逐段保存。',next:'保存全部音频后，交给南风复核时长与完整性。',staleAfter:300,
   progress:{made:46,total:64,saved:43,unit:'段',needsSave:true},
   steps:[s('prepare','拆分章节','accepted',q,2800,'已核对 64 段清单'),s('render','合成与保存','running',m,18,'上次中断已恢复',['prepare'],2),s('review','音频验收','requested',j,2750,'等全部文件保存',['render'])],
   resources:[r('gpu-a','图形计算实例','active',2.4,35,1.03)],
   evidence:[proof('save-a','保存回执 · 43 段','已按清单逐项写入独立存储。',18),proof('index-a','章节清单 · 64 段','已去重、按原章节顺序排列。',2800,'agent')]},
  {id:'build',title:'移动端阅读器适配',group:'软件开发',phase:'blocked',source:'agent',updatedAt:stamp(55),actor:g,note:'窄屏下长标题会遮住返回键。',next:'砚台修复换行与触控区域，复核后再交付。',staleAfter:600,
   steps:[s('ux','布局实现','review',g,520,'改动已提交，尚未验收'),s('qa','回归检查','blocked',j,55,'320 px 横向溢出',['ux'])],evidence:[proof('narrow','窄屏检查未通过','返回键可见宽度不足 24 像素。',55,'reviewer')]},
  {id:'research',title:'电池材料文献补查',group:'深度研究',phase:'requested',source:'coordinator',updatedAt:stamp(120),actor:v,note:'已发起委派，尚未收到启动回执。',next:'等待执行者确认接单，未确认前不重复分派。',staleAfter:300,steps:[s('search','筛选原始论文','requested',v,120)]},
  {id:'archive',title:'课堂录音整理归档',group:'资料归档',phase:'running',source:'storage',updatedAt:stamp(190),actor:q,
   note:'整理完毕，仍有 4 份尚未取得保存回执。',next:'核对归档文件，再请独立复核。',progress:{made:12,total:12,saved:8,unit:'份',needsSave:true},
   resources:[r('disk','临时工作区','active',null,250)],steps:[s('save','备份与核对','running',q,190,'等待保存回执')],evidence:[proof('store','储存回执 · 8 份','尚未验收，临时工作区未释放。',190)]},
  {id:'audit',title:'实验图表校对',group:'数据分析',phase:'review',source:'agent',updatedAt:stamp(600),actor:c,staleAfter:3600,
   note:'原始图表和校对表已备齐。',next:'南风逐项核对单位和坐标轴。',progress:{made:6,total:6,saved:6,unit:'张',needsSave:true},steps:[s('check','复核图例与单位','review',j,600)],evidence:[proof('charts','存档清单 · 6 张','已保存完整图表集。',600)]},
  {id:'meeting',title:'组会纪要关键词索引',group:'资料整理',phase:'starting',source:'service',updatedAt:stamp(1320),actor:v,staleAfter:120,
   note:'最后一条消息是启动请求已受理。',next:'核对服务状态，确认是否真的开始处理。',steps:[s('extract','启动索引器','starting',v,1320)],resources:[r('index','索引服务','unknown',null,1320)]},
  {id:'demo',title:'代码样例回归检查',group:'软件开发',phase:'accepted',source:'reviewer',updatedAt:stamp(1600),actor:z,
   note:'18 条断言均通过，测试环境已回收。',next:'无待处理事项。',progress:{made:18,total:18,saved:18,unit:'项',needsSave:true},
   steps:[s('test','运行与保存报告','accepted',z,1750),s('proof','独立交叉核对','accepted',j,1650,'报告已签收',['test'])],
   resources:[r('runner','临时执行器','released',1.6,1600,0.8)],acceptance:{by:'南风',proofId:'receipt'},
   evidence:[proof('receipt','独立复核回执','18 项结果均可复现。',1650,'reviewer'),proof('report','测试报告已保存','已复查文件数量与条目。',1750)]}
 ]
 const events=[]
 function add(taskId,stepId,rows){rows.forEach(([seq,ago,kind,actor,source,text,attempt=1,override])=>events.push({id:'e'+seq,seq,at:stamp(ago),taskId,stepId:override||stepId,kind,actor,source,text,attempt}))}
 add('audio','render',[
 [1,3600,'request','任务协调','coordinator','交付 64 段音频和章节索引。',1,'prepare'],
 [2,3420,'start','栗子','service','收到启动回执，已确认执行配置。'],
 [3,2800,'verify','松针','agent','拆分完成，分段清单已核对。',1,'prepare'],
 [4,1400,'persist','栗子','storage','已保存 31 段。'],
 [5,1080,'error','栗子','monitor','写入中断，未收到第 32 段的保存回执。'],
 [6,1020,'retry','栗子','agent','从第 32 段重试，不覆盖已保存文件。',2],
 [7,940,'recover','栗子','storage','重新写入成功，保存链路已恢复。',2],
 [8,720,'progress','栗子','monitor','已生成 37 段。',2],
 [9,570,'persist','栗子','storage','确认保存至第 37 段。',2],
 [10,365,'progress','栗子','monitor','已生成 40 段。',2],
 [11,220,'persist','栗子','storage','确认保存至第 40 段。',2],
 [12,70,'progress','栗子','monitor','已生成 46 段。',2],
 [13,18,'persist','栗子','storage','已保存 43 段，另有 3 段待确认。',2]])
 add('build','qa',[[1,2500,'start','砚台','service','开发任务已启动。',1,'ux'],[2,520,'progress','砚台','agent','提交适配版本，等待设备复核。',1,'ux'],[3,55,'error','南风','reviewer','320 像素宽度下，长标题遮挡返回键。']])
 add('research','search',[[1,120,'request','任务协调','coordinator','已发起，未收到启动或实际模型证明。']])
 add('archive','save',[[1,420,'progress','松针','agent','12 份材料已整理完。'],[2,190,'persist','松针','storage','仅 8 份取得保存回执。']])
 add('audit','check',[[1,600,'persist','纸船','storage','已保存全部图表，等待交叉复核。']])
 add('meeting','extract',[[1,1320,'start','青禾','service','收到启动应答，尚未报告实际执行。']])
 add('demo','test',[[1,1750,'persist','木叶','storage','18 项测试报告已保存。'],[2,1650,'verify','南风','reviewer','全部通过独立核验。',1,'proof'],[3,1600,'release','木叶','service','临时执行器已回收。']])
 return {schema:1,stream:'sample',revision:1,observedAt,tasks,events}
}
