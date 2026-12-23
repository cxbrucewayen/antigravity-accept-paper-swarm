/**
 * Accept Paper Swarm (v1.6.0) — Bilingual Plain-Language Showcase Data SSOT
 *
 * Dual-protocol classic IIFE (works offline via file:// and over http/https with zero CORS issues).
 * Recursively deep-freezes and attaches the contract payload to window.APS_SHOWCASE_DATA.
 */
(function (globalScope) {
  'use strict';

  function deepFreeze(target) {
    if (target === null || typeof target !== 'object' || Object.isFrozen(target)) {
      return target;
    }
    var propNames = Object.getOwnPropertyNames(target);
    for (var i = 0; i < propNames.length; i += 1) {
      var value = target[propNames[i]];
      if (value !== null && typeof value === 'object') {
        deepFreeze(value);
      }
    }
    return Object.freeze(target);
  }

  var REPO_URL = 'https://github.com/cxbrucewayen/antigravity-accept-paper-swarm';

  var SHOWCASE_DATA = {
    schemaVersion: '1.0.0',
    meta: {
      productName: 'Accept Paper Swarm',
      versionFull: 'v1.6.0',
      versionShort: 'v1.6',
      repoUrl: REPO_URL,
      license: 'MIT',
      nodeRequirement: 'Node.js >= 20',
      storageKey: 'aps_showcase_state_v1',
      defaultLang: 'zh',
      defaultTheme: 'dark',
      defaultPosterMode: false,
      defaultPainFilter: 'compare',
      defaultScenarioId: 'full-paper',
      defaultTeamGroupId: 'group-1',
      defaultHostId: 'antigravity',
      defaultShellId: 'powershell'
    },

    /* ======================================================================
     * 中文科研大白话数据包 (zh)
     * ====================================================================== */
    zh: {
      ui: {
        pageTitle: 'Accept Paper Swarm · 19 人 AI 论文写作与审稿返修团队',
        pageDescription: '把代码、实验表格和几篇顶刊范文交给我们，还你一篇能直接投稿的 LaTeX 论文。',
        skipToContent: '跳至主要内容',
        copyBtn: '一键复制',
        copiedBtn: '已复制',
        copyInstallPromptBtn: '一键复制自动安装提示词',
        copyLaunchPromptBtn: '一键复制启动话术',
        copyShellCmdBtn: '复制终端命令',
        copyHostCmdBtn: '复制当前环境安装命令',
        toastCopySuccess: '已复制到剪贴板，直接粘贴发给 AI 即可',
        toastCopyFallback: '已为你选中全部指令，请按 Ctrl+C / ⌘C 复制',
        toastPosterOn: '已开启紧凑截图排版',
        toastPosterOff: '已恢复标准舒展排版',
        manualCopyInlineHint: '当前浏览器限制自动写入剪贴板，已为你全选框内指令，请按 Ctrl+C（Mac 按 ⌘C）复制。',
        langSwitchAria: '切换中文或英文界面',
        themeSwitchAria: '切换深空极光或昼光冰晶主题',
        posterSwitchAria: '切换高密度海报截图排版模式',
        githubLinkAria: '在新标签页打开 Accept Paper Swarm GitHub 开源仓库',
        expandGroupLabel: '展开职责与死规矩',
        expandedGroupLabel: '当前展开'
      },

      nav: {
        brandName: 'Accept Paper Swarm',
        versionBadge: 'v1.6',
        backToTopAria: '回到页面顶部',
        anchors: [
          { id: 'pain-points', href: '#pain-points', label: '痛点对比' },
          { id: 'scenarios', href: '#scenarios', label: '5 大功能' },
          { id: 'team', href: '#team', label: '19 人分工' },
          { id: 'guarantees', href: '#guarantees', label: '防翻车保障' },
          { id: 'quickstart', href: '#quickstart', label: '30 秒上手' }
        ],
        langToggle: { zhLabel: '中', enLabel: 'EN' },
        themeToggle: { darkLabel: '深空', lightLabel: '昼光' },
        posterToggle: { label: '海报模式', activeLabel: '海报已开' },
        githubLabel: 'GitHub'
      },

      hero: {
        eyebrow: '开源免费 · MIT 协议 · 支持 Antigravity / Claude Code / Codex / Gemini CLI',
        headlineLines: [
          '把代码、实验表格和几篇顶刊范文交给我们，',
          '还你一篇能直接投稿的 LaTeX 论文。'
        ],
        subheadline:
          '这不是一个人在对话框里瞎编的聊天助手，而是一支由 19 个专职 AI 组成的「论文写作与审稿质检团队」。有人专门读你的代码核对小数点，有人专门联网查每条参考文献真不真，有人专门揣摩顶刊行文逻辑，还有人专门帮你按审稿意见改稿、写逐条回复信——不编假数据、不造假文献、更不会乱动你原稿一分一毫。',
        badges: [
          { id: 'readonly', icon: 'shield-lock', label: '原稿与代码 100% 只读保护' },
          { id: 'literature', icon: 'search-check', label: '每篇文献联网真查防撤稿' },
          { id: 'blind-deai', icon: 'eye-off', label: '独立盲审洗净 AI 翻译腔' },
          { id: 'trio-pdf', icon: 'files-trio', label: '改稿 + 标蓝对比 + 回信一次出齐' }
        ],
        primaryCta: {
          label: '立即复制安装提示词',
          icon: 'copy'
        },
        secondaryCta: {
          label: '看看它能干哪 5 件事 ↓',
          href: '#scenarios',
          icon: 'arrow-down'
        },
        pipeline: {
          ariaLabel: '从只读科研材料到可投稿成品的三段式质检流转窗',
          inputPod: {
            stepTag: '第 1 站 · 只读素材舱',
            title: '你放入的材料',
            lockBadge: '全程只读不碰',
            icon: 'shield-lock',
            items: [
              {
                icon: 'code-csv',
                title: '实验代码与 CSV 结果表',
                detail: 'src/ 与 results/ 原始实验记录'
              },
              {
                icon: 'book-exemplar',
                title: '3~5 篇目标顶刊参考 PDF',
                detail: '只学论证骨架，绝不照抄原句'
              },
              {
                icon: 'layout-template',
                title: '官方 LaTeX 模板或审稿意见',
                detail: '官方模板与原论文文件夹零改动'
              }
            ]
          },
          gatesPod: {
            stepTag: '第 2 站 · 4 道液态质检闸门',
            title: '19 人团队交叉核验',
            statusBadge: '逐关放行',
            gates: [
              { step: '01', icon: 'code-csv', label: '逐数核对真实代码与原表' },
              { step: '02', icon: 'search-check', label: '联网查验文献真伪与撤稿' },
              { step: '03', icon: 'eye-off', label: '独立盲读洗掉 AI 翻译腔' },
              { step: '04', icon: 'layout-template', label: '官方模板编译与字号体检' }
            ]
          },
          outputPod: {
            stepTag: '第 3 站 · 可投稿成品舱',
            title: '交到你手里的成品',
            cleanBadge: '独立目录交付',
            icon: 'files-trio',
            items: [
              {
                icon: 'file-check',
                title: '可直接投稿的洁净终稿 PDF',
                tag: '主稿零批注杂色'
              },
              {
                icon: 'file-diff',
                title: '修改处纯蓝高亮的对比 PDF',
                tag: '标蓝对比 · 待确认标橙'
              },
              {
                icon: 'mail-reply',
                title: '图表号自动对齐的审稿回信 PDF',
                tag: '图表页码联动 · 摘录吻合'
              }
            ]
          }
        }
      },

      painSection: {
        eyebrow: '痛点共鸣 · 单打独斗 vs 19 人专职编辑部',
        title: '平时直接让单个 AI 写论文，为什么总是越帮越忙？',
        subtitle:
          '一个人既当写手又当裁判，聊多几轮必然开始胡编和偷懒。看看 19 人专职团队怎么把这 6 大崩溃瞬间彻底堵死：',
        singleAiBadge: '平时用单 AI',
        teamBadge: '交给 19 人团队',
        filters: [
          { id: 'compare', label: '左右对比视图' },
          { id: 'pain', label: '只看翻车痛点' },
          { id: 'solution', label: '只看团队解法' }
        ]
      },

      painPoints: [
        {
          id: 'fake-citations',
          indexLabel: '01',
          icon: 'search-check',
          title: '假文献与撤稿文章害死人',
          painText:
            '看着像模像样的顶会引用，一查要么作者和年份是编造的，要么根本不存在，甚至不小心引用了早已被撤稿的问题论文。',
          solveLead: '每篇文献联网真查实核。',
          solveText:
            '专人去权威学术数据库逐条比对真伪、补齐正式发表信息、拦截撤稿论文，连正文引用的那两句话和原文意思对不对得上都逐处核实。'
        },
        {
          id: 'drifted-decimals',
          indexLabel: '02',
          icon: 'code-csv',
          title: '聊几轮就抄错实验小数点',
          painText:
            '多改几轮后，表格里的 94.2% 在正文里偷偷变成了 94.8%；或者代码早就更新了超参数，正文里写的还是旧公式。',
          solveLead: '所有数字死锁你的代码和原表。',
          solveText:
            '动笔前先把实验结果钉成“铁账本”，正文里但凡抄错一个小数点、符号和代码对不上，质检员当场拦截打回。'
        },
        {
          id: 'ai-cliches',
          indexLabel: '03',
          icon: 'sparkles-clean',
          title: '满篇 AI 翻译腔 & 照抄原句爆查重',
          painText:
            '给它几篇范文学习，它要么直接照抄别人的长句惹出查重麻烦，要么满篇生硬套话，审稿人扫一眼就看出是 AI 糊弄的。',
          solveLead: '只学顶刊行文骨架，写完再过“盲审关”。',
          solveText:
            '先把范文的论证节奏拆解成句式指南（绝不抄原句）；初稿写完后，交给完全没看过大纲的独立盲审员按同行眼光审读，把 AI 套话彻底洗净。'
        },
        {
          id: 'lazy-pdf',
          indexLabel: '04',
          icon: 'file-markdown',
          title: '读长 PDF 偷懒吞大表、丢公式',
          painText:
            '扔进去一篇 30 页的双栏论文，读到后半段就开始敷衍，跨页大表写个“略”，复杂公式上下标全丢，还擅自给你翻译成中文。',
          solveLead: '每 10 页派专人拿高清原图逐页对着看。',
          solveText:
            '保持原文不乱翻译、不漏一行表格数据、不丢一个数学符号，哪一页没核对过关就不准合稿。'
        },
        {
          id: 'collateral-edits',
          indexLabel: '05',
          icon: 'shield-lock',
          title: '改审稿意见到处乱改，还把回信写进正文',
          painText:
            '明明只让它改第 3 节的一段话，它顺手把你打磨好的摘要也重写了，甚至把“正如审稿人 2 建议的那样”这种回信话术直接写进了论文正文！',
          solveLead: '指哪打哪，圈外多动一个标点都不行。',
          solveText:
            '原稿文件夹全程只读；每条修改只准在划定段落内动刀，越界立刻报警拦截，论文正文绝不混入半句应付审稿人的补丁腔。'
        },
        {
          id: 'desynced-reply',
          indexLabel: '06',
          icon: 'mail-reply',
          title: '审稿回信与正文图表号脱节',
          painText:
            '返修时正文新插了一张图，审稿回信里写的还是旧图号 Fig. 3；回信里贴的修改后段落跟最终 PDF 对不上，直接惹恼审稿人。',
          solveLead: '洁净终稿 + 纯蓝高亮对比稿 + 逐条回复信一次出齐。',
          solveText:
            '图表编号和页码随编译结果自动联动更新，回信摘录与终稿逐字吻合；拿不准的地方贴心标成醒目橙色提醒你亲手确认。'
        }
      ],

      scenariosSection: {
        eyebrow: '5 大科研场景 · 按需点选即用',
        title: '具体能帮你干哪 5 件事？按需点选，不用每次跑全套',
        subtitle:
          '无论是写新论文、熬夜回审稿意见，还是单纯想把几十篇 PDF 转成笔记、给文献库捉虫，切换下方标签即可查看材料清单并一键复制启动话术：',
        fieldLabels: {
          whenToUse: '什么时候用',
          youProvide: '你只需放什么材料',
          teamDoes: '团队自动干什么',
          youGet: '最终交给你什么文件',
          launchPrompt: '现成大白话启动指令（直接复制发给 AI）'
        }
      },

      scenarios: [
        {
          id: 'full-paper',
          tabLabel: '① 从零写一篇新论文',
          shortBadge: '写新论文',
          icon: 'pen-paper',
          title: '从零写出一篇结构地道、数据零差错的可投稿 LaTeX 论文',
          whenToUse:
            '代码跑通了、实验结果表格和配图已经就绪，想参考几篇同领域顶刊/顶会的行文水准，套用官方 LaTeX 模板直接生成一篇结构地道、数据零差错、能直接投稿的完整论文。',
          youProvide: [
            'src/ —— 你的实验源代码（全程只读）',
            'results/ —— CSV 结果表、日志与实验图（全程只读）',
            'inputs/exemplars/ —— 3~5 篇目标期刊/会议参考论文 PDF（或已提炼好的写作指南包）',
            'inputs/template/ —— 目标刊物官方 LaTeX 模板',
            'inputs/notes/ —— 可选的方法草稿或核心思路说明'
          ],
          teamDoes: [
            '精读参考范文拆解各章节论证节奏，同时进代码和原表把所有实验指标立成铁账本',
            '联网检索真实文献并核查撤稿记录，动笔前先做一轮大纲预审',
            '多章节并行写初稿，由数据核对员和独立盲审员双关把关，彻底洗掉 AI 翻译腔',
            '套用官方模板编译排版、发起多视角模拟审稿并精准打磨定稿'
          ],
          youGet: [
            'deliverables/<论文标题> paper/ 下的完整可投稿 LaTeX 源码树',
            '联网逐篇核验无误的 references.bib 文献库',
            '零报错、零超页的终版 paper.pdf',
            '《质量核验交付总表》与《领域专业术语表》'
          ],
          launchPrompt:
            '/swarm 启动 accept-paper-swarm：帮我从零写一篇新论文。参考顶刊范文在 inputs/exemplars/，源代码在 src/，实验结果表格在 results/，目标期刊官方模板在 inputs/template/。请先核对所有实验数据与真实文献，写完经过独立盲审洗掉 AI 翻译腔，把可直接投稿的 LaTeX 源码与 PDF 导出到 deliverables/。',
          revisionTriptych: null
        },
        {
          id: 'paper-revision',
          tabLabel: '② 按审稿/导师意见改稿+写回信',
          shortBadge: '审稿返修',
          icon: 'git-revision',
          title: '原稿零改动精准修稿，一次出齐洁净主稿、标蓝对比稿与逐条回复信',
          whenToUse:
            '收到期刊/会议审稿人返修意见（Major / Minor Revision）或导师批注，需要在绝对不碰坏原稿的前提下指哪改哪，并同步交出标蓝高亮对比稿和排版精美的逐条回复信。',
          youProvide: [
            'inputs/my-paper/ —— 你现有的 LaTeX 论文文件夹（全程 100% 只读保护，零改动）',
            'inputs/notes/reviews.md —— 审稿人或导师的具体修改意见',
            'src/ 与 results/ —— 可选，供核对代码细节与已有实验数据'
          ],
          teamDoes: [
            '先复制独立工作副本并核实每条审稿意见（看漏原文的礼貌澄清，缺实验或有冲突的先请示你拍板）',
            '划定允许修改的精确段落范围，在圈内精准改稿，绝不在正文混入应付审稿人的回复话术',
            '自动把最新编译出的图表号、公式号和页码同步进逐条回复信，确保回信摘录与终稿一字不差',
            '经越界检查、盲读去 AI 味与版面字号实测全绿后打包交付'
          ],
          youGet: [
            '可直接上传投稿系统的干净新版 PDF（无任何标记杂色）',
            '修改处纯蓝高亮、待作者确认处醒目橙色标记的审稿人对比 PDF',
            '图表页码自动对齐的逐条审稿回复信（.pdf + .tex + .md）与修改详单'
          ],
          launchPrompt:
            '/swarm 启动 accept-paper-swarm：帮我按审稿意见改稿并写回复信。原论文在 inputs/my-paper/（请保持原文件夹只读不碰），审稿意见在 inputs/notes/reviews.md，代码与实验表在 src/ 和 results/。请只针对审稿意见指出的段落精准修改，拿不准的数据用醒目橙色标出待我确认，在 deliverables/ 一次性生成干净新版 PDF、修改处标蓝的对比 PDF 和图表号自动对齐的逐条审稿回复信 PDF。',
          revisionTriptych: {
            heading: '返修三联成品视觉预览（一次构建同步出齐）',
            subheading: '主稿清清爽爽、对比稿改了哪一目了然、回复信图表页码与终稿摘录逐字联动：',
            sheets: [
              {
                kind: 'clean',
                fileName: 'paper_revised.pdf',
                badge: '直接上传期刊主稿',
                icon: 'file-check',
                paperSectionTitle: '3.2 Ablation on Dynamic Routing',
                paragraphBefore:
                  'We evaluate dynamic routing overhead across sequence lengths from 512 to 4096 tokens under identical hardware budgets.',
                equationTex: 'L_total = L_task + λ · L_reg',
                tableCaption: 'Table 2: Accuracy & Latency on Benchmark-X',
                tableRows: [
                  ['Dense Baseline', '91.4%', '18.6 ms'],
                  ['Dynamic Routing (Ours)', '94.2%', '11.9 ms']
                ],
                cleanParagraphAfter:
                  'As reported in Table 2 and Fig. 4, sparse gating reduces end-to-end latency by 36.0% while improving accuracy by 2.8 percentage points.'
              },
              {
                kind: 'marked',
                fileName: 'paper_marked_for_reviewers.pdf',
                badge: '供审稿人秒看改了哪',
                icon: 'file-diff',
                legendBlue: '纯蓝：精准修改处',
                legendOrange: '深橙：待作者确认',
                untouchedTag: '未动段落 · 标点零改动',
                untouchedExcerpt:
                  'We evaluate dynamic routing overhead across sequence lengths from 512 to 4096 tokens under identical hardware budgets.',
                blueAddedText:
                  'As reported in Table 2 and Fig. 4, sparse gating reduces end-to-end latency by 36.0% while improving accuracy by 2.8 percentage points.',
                orangeAuthorCheck: '[待作者确认：补充 batch=64 实测耗时]'
              },
              {
                kind: 'response',
                fileName: 'response-to-reviewers.pdf',
                badge: '图表页码随正文自动联动',
                icon: 'mail-reply',
                reviewerHeader: 'Reviewer #2 · Comment 3',
                reviewerQuote:
                  '"Please quantify the wall-clock latency overhead of dynamic routing in Section 3.2."',
                politeReply:
                  '感谢审稿人的宝贵建议。我们已在第 3.2 节补充了实测延迟对比表（Table 2）与吞吐曲线（Fig. 4），正文修订摘录如下：',
                xrefBadges: ['Fig. 4', 'Table 2', 'Page 6, Sec 3.2'],
                verbatimLabel: '与终稿逐字吻合的修订摘录',
                verbatimQuote:
                  'As reported in Table 2 and Fig. 4, sparse gating reduces end-to-end latency by 36.0% while improving accuracy by 2.8 percentage points.'
              }
            ]
          }
        },
        {
          id: 'style-pack',
          tabLabel: '③ 把顶刊写作套路打包复用',
          shortBadge: '提炼写作套路',
          icon: 'layers-playbook',
          title: '把几篇欣赏的顶刊代表作提炼成长期可复用的《领域写作指南包》',
          whenToUse:
            '手头攒了几篇本领域公认写得极好的顶刊/顶会代表作，想把它们的论证节奏、高频术语搭配和各章句式骨架提炼成一套长期可复用的“课题组写作秘籍”。',
          youProvide: [
            'inputs/exemplars/*.pdf —— 3~5 篇你欣赏的同领域高水平英文论文 PDF'
          ],
          teamDoes: [
            '先把每篇范文 PDF 高清无损转成结构化全文，逐页核对零遗漏',
            '按摘要、引言、相关工作、方法、实验、结论逐章提炼论证铺垫逻辑与填空式句式骨架',
            '自动剔除范文私有的模型名和特殊设定，严查确保没有连续照抄范文原句'
          ],
          youGet: [
            'deliverables/writing-standards/ 下的按章《领域写作手册》',
            '跨章叙事衔接清单与《领域专业术语表》',
            '以后写任何新论文，直接放进新项目的 inputs/writing-standards/ 就能免解析秒速复用'
          ],
          launchPrompt:
            '/swarm 启动 accept-paper-swarm：帮我把 inputs/exemplars/ 里的几篇顶刊 PDF 提炼成一套可复用的《领域写作指南包》（只提炼各章节的论证结构、专业术语和地道句式骨架，绝不照抄范文原句），检查合格后导出到 deliverables/writing-standards/，方便我以后写新论文直接复用。',
          revisionTriptych: null
        },
        {
          id: 'pdf-to-md',
          tabLabel: '④ 论文 PDF 无损转 Markdown',
          shortBadge: 'PDF 无损转写',
          icon: 'file-markdown',
          title: '复杂双栏论文 PDF 1:1 无损转 Markdown，每 10 页高清原图逐页把关',
          whenToUse:
            '需要批量精读几十页复杂的双栏英文论文 PDF、做文献笔记或搭建本地知识库，受够了普通转换工具把公式变乱码、跨页大表格吞掉一半。',
          youProvide: [
            'inputs/exemplars/*.pdf —— 1 篇或多篇需要转换的学术论文 PDF'
          ],
          teamDoes: [
            '解开双栏排版缠绕，剥离页眉页脚干扰，1:1 原文转写（绝不擅自翻译或缩写省略）',
            '完整还原复杂行内/块级 LaTeX 数学公式、跨页大表格与文末参考文献',
            '每 10 页派一位独立核对员拿着高清页面截图逐页找茬，全部过关才合稿导出'
          ],
          youGet: [
            'deliverables/pdf-markdown/<论文名>/ 下的完整 .full.md 全文',
            '按章节切分好的 Markdown 切片与原页版式索引',
            '逐页记录核对结果的《逐页核验报告》'
          ],
          launchPrompt:
            '/swarm 启动 accept-paper-swarm：帮我把 inputs/exemplars/ 下的全部英文论文 PDF 1:1 无损转换成 Markdown（保持英文原文不乱翻译，完整保留所有数学公式上下标、跨页大表格与参考文献），每 10 页派专人对照高清页面原图逐页核对无误后，导出到 deliverables/pdf-markdown/。',
          revisionTriptych: null
        },
        {
          id: 'bib-audit',
          tabLabel: '⑤ 给现有参考文献做全面体检',
          shortBadge: '文献库体检',
          icon: 'bib-audit',
          title: '投稿前给现有 .bib 文献库做联网大扫除：查真伪、防撤稿、核正文引用',
          whenToUse:
            '自己写好了论文初稿，投稿前想给 .bib 文献库做一次彻底大扫除——怕里面混进了假文献、撤稿论文、作者名字拼错，或者正文里引用的意思跟人家原文根本对不上。',
          youProvide: [
            '你现有的 references.bib 文献文件',
            '论文 .tex 源码（支持包含 \\input 子章节的多文件工程）'
          ],
          teamDoes: [
            '扫描全文每一处引用上下文，保持你原有的引用标签（Citation Key）和条目顺序分毫不变',
            '多路并行联网查验每篇文献真伪、补齐完整作者署名顺序、筛查撤稿记录，并把 arXiv 预印本自动升级为正式发表的顶会/期刊版本',
            '逐处核对正文引用的前后语句是否与原论文真实内容吻合'
          ],
          youGet: [
            '保标签保顺序清理升级后的 references.bib',
            '自动保留的原文件备份 references.bib.bak',
            '逐条标注核验结果的《文献体检报告（lit-check.md）》'
          ],
          launchPrompt:
            '/swarm 启动 accept-paper-swarm：帮我给现有的 references.bib 和论文正文 main.tex 做一次参考文献全面体检。保持我原有的引用标签和顺序不变，联网逐篇核查文献真伪、完整作者顺序与撤稿记录，把预印本自动升级为正式发表版本，核对正文每处引用有没有张冠李戴，并自动备份原文件。',
          revisionTriptych: null
        }
      ],

      team: {
        eyebrow: '19 人学术编辑部 · 1 位总编管家 + 9 组黄金搭档',
        title: '为什么 19 个专职角色互相盯防，比单个大模型靠谱得多？',
        subtitle:
          '就像顶级学术期刊编辑部一样：1 位总编管家统筹全局，4 个阶段下的 9 组黄金搭档（共 18 位专职专家）严格执行「一人干活 ⇄ 一人独立核对」。点击任意一组查看他们的职责与死规矩：',
        coordinator: {
          badge: '全局统筹 · 1 人',
          icon: 'compass-editor',
          title: '总编管家（总控）',
          summary:
            '只管排期派活、分派任务和汇总进度，绝不自己动手写半句论文正文、改文献库或涂改质检报告。只有遇到必须作者本人拿主意的大事（比如缺某组实验、两位审稿人要求正好相反），才会整理成清晰的选择题请你拍板，绝不自作主张胡编。',
          highlights: [
            '绝不代写半句正文或涂改质检报告',
            '大事做成清晰选择题请作者拍板',
            '全程守护原稿只读与里程碑放行'
          ]
        },
        fieldLabels: {
          maker: '谁负责干活产出',
          checker: '谁负责独立核对',
          redLine: '绝不越界的死规矩'
        },
        stages: [
          { id: 'stage-1', stepBadge: 'Stage 1', title: '阶段 1：资料精读与数据立账' },
          { id: 'stage-2', stepBadge: 'Stage 2', title: '阶段 2：大纲预审、盲审去 AI 味与排版' },
          { id: 'stage-3', stepBadge: 'Stage 3', title: '阶段 3：多视角同行模拟审稿' },
          { id: 'stage-4', stepBadge: 'Stage 4', title: '阶段 4：精准动刀与净室交付' }
        ],
        groups: [
          {
            id: 'group-1',
            stageId: 'stage-1',
            groupNumber: '01',
            headcount: 2,
            countBadge: '2 人搭档',
            icon: 'file-markdown',
            name: '资料精读组',
            tagline: '范文转写员 ⇄ 高清原图核对员',
            makerDuty:
              '范文转写员把双栏 PDF 1:1 还原为结构化文字、完整 LaTeX 数学公式、跨页大表格与页码索引。',
            checkerDuty:
              '原图核对员每 10 页一组，拿着高清页面截图逐页检查有没有漏段、串行、丢上下标或偷懒省略表格。',
            redLine:
              '严禁擅自翻译语种或缩写原文；核对员只准提意见打回，绝不准自己动手改转写稿。'
          },
          {
            id: 'group-2',
            stageId: 'stage-1',
            groupNumber: '02',
            headcount: 2,
            countBadge: '2 人搭档',
            icon: 'layers-playbook',
            name: '文风提炼组',
            tagline: '文风提炼员 ⇄ 防抄袭检查员',
            makerDuty:
              '文风提炼员按章节拆解顶刊范文的论证铺垫套路、句式骨架与专业术语表，并把范文私有模型名列入禁用黑名单。',
            checkerDuty:
              '防抄袭检查员逐条比对指南与范文原文，严查有没有连续照抄原句或把单篇范文的特殊假设当成通用规律。',
            redLine:
              '严禁把范文原句当模板照搬；检查员无权直接修改写作指南文件。'
          },
          {
            id: 'group-3',
            stageId: 'stage-1',
            groupNumber: '03',
            headcount: 2,
            countBadge: '2 人搭档',
            icon: 'code-csv',
            name: '实验数据组',
            tagline: '素材立账员 ⇄ 数据复核员',
            makerDuty:
              '素材立账员只读扫描你的源代码、配置与 CSV 表格，把所有公式符号、实验数值与图表清单钉成“铁账本”。',
            checkerDuty:
              '数据复核员逐项核对公式与代码实现、表格均值与原始记录是否完全一致，把存疑冲突汇总成作者确认题。',
            redLine:
              '严禁改动用户一行源代码或一个 CSV 数据格；严禁替作者瞎编实验异常解释。'
          },
          {
            id: 'group-4',
            stageId: 'stage-1',
            groupNumber: '04',
            headcount: 2,
            countBadge: '2 人搭档',
            icon: 'search-check',
            name: '文献核查组',
            tagline: '文献检索员 ⇄ 文献把关员',
            makerDuty:
              '文献检索员联网查询权威学术库，整理观点卡片并生成格式规范的 .bib 文献库（返修与体检时严格保留原引用标签）。',
            checkerDuty:
              '文献把关员逐篇严查文献是否真实存在、作者署名顺序是否完整、是否已被撤稿，以及正文引用是否张冠李戴。',
            redLine:
              '全团队只有文献检索员能写 .bib；写正文的人严禁自己手敲文献，文献员也严禁代写论文正文。'
          },
          {
            id: 'group-5',
            stageId: 'stage-2',
            groupNumber: '05',
            headcount: 1,
            countBadge: '1 人 + 预审会诊',
            icon: 'book-exemplar',
            name: '大纲统筹组',
            tagline: '大纲总师 ⇄ 动笔前模拟预审',
            makerDuty:
              '大纲总师在动笔前排好全篇故事线、全文缩写词表、各章字数预算与论点-证据映射表。',
            checkerDuty:
              '开写前先拉两位模拟审稿人给大纲做一轮预审，核对各项主张是否有证据支持、结构是否清楚，合格后才准分头动笔。',
            redLine:
              '严禁捏造账本里没有的实验指标或未核实的文献标签。'
          },
          {
            id: 'group-6',
            stageId: 'stage-2',
            groupNumber: '06',
            headcount: 3,
            countBadge: '3 人双审组',
            icon: 'eye-off',
            name: '初稿与去 AI 味组',
            tagline: '章节主笔 ⇄ 事实核对员 + 独立盲审员',
            makerDuty:
              '章节主笔按各自负责的章节并行执笔，严格照着数据铁账本和对应章节的写作指南落笔。',
            checkerDuty:
              '双裁判把关：1 位事实核对员逐句查实验小数点与术语一致性 + 1 位完全没看过大纲的独立盲审员专门通读，洗掉浓重 AI 翻译腔。',
            redLine:
              '盲审员从程序上被隔离，看不到大纲和审稿单，杜绝先入为主放水；两位裁判均无权直接动手改 .tex 正文。'
          },
          {
            id: 'group-7',
            stageId: 'stage-2',
            groupNumber: '07',
            headcount: 2,
            countBadge: '2 人搭档',
            icon: 'layout-template',
            name: 'LaTeX 排版组',
            tagline: '官方模板排版师 ⇄ 物理版面质检员',
            makerDuty:
              '排版师套用目标期刊/会议官方模板编译 PDF（返修时同步构建洁净终稿、纯蓝对比稿与审稿回信三份 PDF）。',
            checkerDuty:
              '版面质检员用本地测量程序加高清页面图逐页严查：编译报错、超页、表格冲出边距、字号缩成“蚊子字”或并排图歪斜。',
            redLine:
              '严禁偷改官方 .cls/.sty 模板页边距作弊；严禁为了凑页数擅自删减正文实验结论或改数字。'
          },
          {
            id: 'group-8',
            stageId: 'stage-3',
            groupNumber: '08',
            headcount: 2,
            countBadge: '2 人搭档',
            icon: 'users-pair',
            name: '模拟审稿组',
            tagline: '多视角模拟审稿人 ⇄ 审稿事实核实员',
            makerDuty:
              '多位模拟审稿人互不通气，分别从创新性、方法严密性、实验说服力等挑剔同行视角独立找硬伤。',
            checkerDuty:
              '审稿核实员先向代码组和文献组求证事实——审稿人看漏原文的当场澄清，真硬伤拆解成可执行、不越界的改稿清单。',
            redLine:
              '严禁空泛吹捧或串通放水；严禁不核实已有资产就盲目逼作者重跑大实验。'
          },
          {
            id: 'group-9',
            stageId: 'stage-4',
            groupNumber: '09',
            headcount: 2,
            countBadge: '2 人搭档',
            icon: 'git-revision',
            name: '精准改稿与回信组',
            tagline: '限域改稿主笔 ⇄ 越界与回信质检员',
            makerDuty:
              '改稿主笔严格在划定的段落锚点内动刀修稿，并编写图表页码自动对齐、语气不卑不亢的逐条审稿回复信。',
            checkerDuty:
              '返修质检员逐字比对原稿与改后稿：严查有没有乱动未授权段落、正文有没有混入回信话术、回信摘录与终稿是否逐字吻合。',
            redLine:
              '原论文文件夹全程 0 字节改动；任何越界修改或回信图文不一致直接拦截不准出厂。'
          }
        ],
        emergenciesTitle: '遇到这 5 种突发情况，团队怎么自动配合？',
        emergenciesSubtitle:
          '不是死板的单向流水线——已完工的角色静默待命零开销，遇到跨专业问题随时点对点会诊：',
        emergencies: [
          {
            id: 'missing-cite',
            number: '01',
            icon: 'search-check',
            trigger: '写到一半发现缺篇关键文献',
            resolution:
              '写手绝不自己瞎编引用，而是留下待补标记并呼叫待命的文献检索员联网补查、经文献把关员核验真伪后再精准回填。'
          },
          {
            id: 'code-verify',
            number: '02',
            icon: 'code-csv',
            trigger: '改稿时需要核对代码细节或实验版本',
            resolution:
              '直接唤醒实验数据组回查源码行号与原始 CSV 表格给出确凿证据，既不靠猜，也不用小事频繁打扰作者。'
          },
          {
            id: 'page-overflow',
            number: '03',
            icon: 'layout-template',
            trigger: '套进模板后超页或大表格太宽',
            resolution:
              '排版师绝不偷偷删你的正文或把表格缩成看不清的蚊子字，而是联合大纲总师把次要证明或详表规范移入附录/补充材料。'
          },
          {
            id: 'reviewer-misread',
            number: '04',
            icon: 'mail-reply',
            trigger: '审稿人看漏了原文或提出离谱要求',
            resolution:
              '审稿核实员先拉代码组与文献组核清事实：原文已有的内容不乱改正文，直接在回复信中礼貌指出具体章节与图表位置化解误会。'
          },
          {
            id: 'author-call',
            number: '05',
            icon: 'compass-editor',
            trigger: '遇到只有作者本人能拍板的大事',
            resolution:
              '遇到缺某组新实验、两位审稿人要求矛盾或需跨章节同步调整时，总编管家汇总成带推荐方案的选择题请你拍板；暂未补齐的数据在对比稿中标为醒目橙色提醒你确认。'
          }
        ]
      },

      guaranteesSection: {
        eyebrow: '4 大防翻车硬保障 · 本地确定性程序把关',
        title: '为什么敢保证不胡编乱改？不只是提示词，背后有 17 个本地质检程序替你把死关',
        subtitle:
          '光靠叮嘱大模型“请认真一点”是没有用的。我们在你本地电脑上内置了毫秒级确定性校验程序，从物理权限上把翻车路子堵死：'
      },

      guarantees: [
        {
          id: 'readonly-lock',
          bentoSpan: 'wide',
          icon: 'shield-lock',
          chip: '物理级只读加锁',
          title: '你的原文件与官方模板 100% 只读加锁',
          description:
            '你的实验源代码、CSV 数据表、待返修的原论文文件夹，以及期刊官方 .cls/.sty 排版模板全程处于程序级只读保护之下。所有草稿在独立工作区流转，最终成品导出到干净的 deliverables/ 目录，绝无改坏原稿的可能。'
        },
        {
          id: 'maker-checker-separation',
          bentoSpan: 'narrow',
          icon: 'users-pair',
          chip: '写审硬隔离',
          title: '干活与核对程序级分权，绝无“自写自审”',
          description:
            '写正文的人从底层权限上就被禁止触碰质检报告和 .bib 文献库；负责核对的质检员也被禁止顺手修改你的稿子；连洗 AI 翻译腔的盲审员都看不到大纲和审稿单——谁也别想既当运动员又当裁判员。'
        },
        {
          id: 'measured-pdf-geometry',
          bentoSpan: 'narrow',
          icon: 'layout-template',
          chip: '版面毫秒级实测',
          title: '真刀真枪量出来的排版与字号质量',
          description:
            '不靠大模型肉眼瞎猜版面好不好看。内置本地 PDF 几何测量程序，毫秒级实测生成 PDF 的表格字号清不清楚、并排子图有没有歪斜、公式表格有没有冲出页边距，连 Windows 下 PDF 阅读器占用了文件都能自动安全另存不崩盘。'
        },
        {
          id: 'three-round-cap',
          bentoSpan: 'wide',
          icon: 'shield-check',
          chip: '防死循环 · 缺项标橙',
          title: '最多打回 3 轮防死循环，缺数据标橙绝不瞎编',
          description:
            '任何一轮质检打回重改最多不超过 3 次，绝不陷入死循环白烧额度；遇到确实需要你补充实验或确认基金号的地方，要么弹窗请你拍板，要么在 PDF 里用醒目深橙色标出待确认项，绝不偷偷编造数字糊弄过去。'
        }
      ],

      acknowledgements: {
        title: '站在开源巨人的肩膀上 —— 深度吸收并工程化落地了 22 个知名开源科研项目的优秀思路',
        subtitle: '悬停或聚焦查看所吸收的方法论精髓，点击直达对应 GitHub 开源仓库：',
        items: [
          {
            index: 1,
            name: 'MinerU',
            url: 'https://github.com/opendatalab/MinerU',
            borrowedIdea: '双栏学术排版阅读顺序还原、页眉页脚剥离与数学公式转 LaTeX'
          },
          {
            index: 2,
            name: 'Docling',
            url: 'https://github.com/docling-project/docling',
            borrowedIdea: '文档章节层级树解析、复杂表格结构识别与页面坐标映射'
          },
          {
            index: 3,
            name: 'Marker',
            url: 'https://github.com/datalab-to/marker',
            borrowedIdea: '高速学术 PDF 转结构化 Markdown 与跨页大表格无损拼接'
          },
          {
            index: 4,
            name: 'Claude Scientific Writer',
            url: 'https://github.com/K-Dense-AI/claude-scientific-writer',
            borrowedIdea: '先查证后落笔的科研写作规范、文风校准与本地文献核验脚本架构'
          },
          {
            index: 5,
            name: 'SurveyForge',
            url: 'https://github.com/InternScience/SurveyForge',
            borrowedIdea: '范文结构属性树拆解与按需增量文献检索组织方法'
          },
          {
            index: 6,
            name: 'data-to-paper',
            url: 'https://github.com/Technion-Kishony-lab/data-to-paper',
            borrowedIdea: '从论文正文里的每个数字反向追溯回 CSV 数据格与源代码行号'
          },
          {
            index: 7,
            name: 'AutoResearchClaw',
            url: 'https://github.com/aiming-lab/AutoResearchClaw',
            borrowedIdea: '实验数值铁账本核对与遇到关键分歧自动暂停请示作者的节流机制'
          },
          {
            index: 8,
            name: 'PaperQA2',
            url: 'https://github.com/Future-House/paper-qa',
            borrowedIdea: '带撤稿筛查的学术文献检索、原文证据摘录与证据不足诚实留白机制'
          },
          {
            index: 9,
            name: 'ScholarCopilot',
            url: 'https://github.com/TIGER-AI-Lab/ScholarCopilot',
            borrowedIdea: '写稿中途发现缺引用时即时唤醒文献员检索回填的中断协同思路'
          },
          {
            index: 10,
            name: 'WriteHERE',
            url: 'https://github.com/principia-ai/WriteHERE',
            borrowedIdea: '检索、推理与执笔异构分工及任务挂起恢复机制'
          },
          {
            index: 11,
            name: 'rebiber',
            url: 'https://github.com/yuchenlin/rebiber',
            borrowedIdea: '保持原有引用标签不变，将 arXiv 预印本自动升级为正式发表版本'
          },
          {
            index: 12,
            name: 'bibtex-tidy',
            url: 'https://github.com/FlamingTempura/bibtex-tidy',
            borrowedIdea: 'BibTeX 文献去重、字段规范化与专有名词缩写大小写花括号保护'
          },
          {
            index: 13,
            name: 'PaperOrchestra',
            url: 'https://github.com/google-research/paper-orchestra',
            borrowedIdea: '宏观与微观引用槽位规划及多章节解耦并行写作调度'
          },
          {
            index: 14,
            name: 'STORM / Co-STORM',
            url: 'https://github.com/stanford-oval/storm',
            borrowedIdea: '多专家共享任务黑板与低打扰的人机协同拍板体验'
          },
          {
            index: 15,
            name: 'Paper2Poster',
            url: 'https://github.com/Paper2Poster/Paper2Poster',
            borrowedIdea: '排版员与版面核对员闭环对话，协商版面微调与详表移入附录'
          },
          {
            index: 16,
            name: 'AI-Scientist-v2',
            url: 'https://github.com/SakanaAI/AI-Scientist-v2',
            borrowedIdea: '净室上下文审稿与结合高清渲染图、图注和正文的联合视觉核对'
          },
          {
            index: 17,
            name: 'MARG',
            url: 'https://github.com/allenai/marg-reviewer',
            borrowedIdea: '下审稿结论前先跨章节交叉核实原文事实，大幅减少误判'
          },
          {
            index: 18,
            name: 'AgentReview',
            url: 'https://github.com/Ahren09/AgentReview',
            borrowedIdea: '评分前先做事实澄清与多视角审稿偏见校准'
          },
          {
            index: 19,
            name: 'DeepReviewer-v2',
            url: 'https://github.com/ResearAI/DeepReviewer-v2',
            borrowedIdea: '联网实时核查相关工作新颖性差距并强制审稿意见绑定原文精确段落'
          },
          {
            index: 20,
            name: 'TreeReview',
            url: 'https://github.com/YuanChang98/tree-review',
            borrowedIdea: '围绕核心论点、数学公式与实验证据构建可证伪的逐层追问树'
          },
          {
            index: 21,
            name: 'AgentLaboratory',
            url: 'https://github.com/SamuelSchmidgall/AgentLaboratory',
            borrowedIdea: '专家随叫随到会诊与最小波及半径的局部精准改稿机制'
          },
          {
            index: 22,
            name: 'MetaGPT · LangGraph-Swarm · Magentic-One · CAMEL',
            url: 'https://github.com/FoundationAgents/MetaGPT',
            borrowedIdea: '角色私有文档主权、白名单交接、最多 3 轮防死循环账本与阻塞工单流转'
          }
        ]
      },

      geekDrawer: {
        summaryLabel: '想看底层硬核技术细节？（开发者展开：17 个零依赖本地校验子命令一览）',
        introNote:
          '内置于本地插件的确定性校验引擎，仅依赖 Node.js >= 20 原生标准库，零外部 npm 依赖，单次线性静态扫描耗时低于 100 毫秒：',
        cliBadge: 'Node.js >= 20 · Zero Dependencies · <100ms',
        subcommands: [
          {
            index: 1,
            name: 'init-workspace',
            summary: '初始化隔离工作区、成品目录与 18 个专职角色文件写权限表'
          },
          {
            index: 2,
            name: 'pdf-probe',
            summary: '探测 PDF 页数与版面复杂度，自动规划每 10 页一组的核对分片'
          },
          {
            index: 3,
            name: 'pdf-render-pages',
            summary: '将指定 PDF 页渲染为 300 DPI 高清图像供核对员逐页比对'
          },
          {
            index: 4,
            name: 'pdf-md-lint',
            summary: '静态检查转写 Markdown 的公式闭合、表格结构、未翻译完整性与逐页核验覆盖率'
          },
          {
            index: 5,
            name: 'style-lint',
            summary: '校验《领域写作指南包》章节完整性、术语一致性，拦截原句照搬与范文私有词泄漏'
          },
          {
            index: 6,
            name: 'citation-map',
            summary: '毫秒级递归扫描多文件 LaTeX 引用树，提取每处引用的前后两句上下文'
          },
          {
            index: 7,
            name: 'lit-lookup',
            summary: '联合 CrossRef、OpenAlex、Semantic Scholar 与 Unpaywall 核查真实元数据与撤稿状态'
          },
          {
            index: 8,
            name: 'bib-canonicalize',
            summary: '规范化 .bib 字段、保护专有名词大小写、将预印本升级为正式版并支持原文件备份'
          },
          {
            index: 9,
            name: 'bib-audit',
            summary: '核查悬空引用、未决占位符、撤稿拦截与全库文献核验状态守恒'
          },
          {
            index: 10,
            name: 'template-probe',
            summary: '自动识别 NeurIPS/ICML/ICLR/ACL/CVPR/IEEE/ACM/Springer/Elsevier 等官方模板与页数规范'
          },
          {
            index: 11,
            name: 'manuscript-lint',
            summary: '核查实验数值漂移、缩写首次定义、章节字数区间、图表标题规范，并拦截正文中的审稿回复话术'
          },
          {
            index: 12,
            name: 'log-audit',
            summary: '解析编译日志报错、未定义引用与超宽行，并直接测量 PDF 字体嵌入、表格字号与并排图对齐精度'
          },
          {
            index: 13,
            name: 'revision-init',
            summary: '建立原稿字节级指纹快照、克隆隔离返修副本、预置审稿回信模板并锁定单文件改稿范围'
          },
          {
            index: 14,
            name: 'revision-scope-audit',
            summary: '校验原论文文件夹 0 字节改动，确保所有修改严格落在获准段落与术语同步白名单内'
          },
          {
            index: 15,
            name: 'marked-manuscript',
            summary: '在独立沙盒生成纯蓝高亮修改对比稿并保留醒目深橙色待作者确认标记，核验正文词汇 100% 一致'
          },
          {
            index: 16,
            name: 'response-letter-lint',
            summary: '校验审稿回信是否逐条配对、图表页码是否与终稿联动同步、引用摘录是否与新版 .tex 一字不差'
          },
          {
            index: 17,
            name: 'stage-deliverable',
            summary: '剥离编译临时文件、复核模板完整性、汇总待确认项清单，将洁净成品包安全导出至 deliverables/'
          }
        ]
      },

      quickstart: {
        eyebrow: '30 秒极速上手 · 零依赖一键安装',
        title: '复制一段话发给你的 AI 工具，30 秒装好开用',
        subtitle:
          '前置要求仅需本机装有 Node.js（>= 20）和 Git（如需本地编译 PDF 可配 TeX Live / MiKTeX）。零第三方运行时依赖，永远自动拉取 GitHub 最新版：',
        step1Title: '第一步：选择你正在使用的运行环境',
        hosts: [
          {
            id: 'antigravity',
            label: 'Antigravity',
            badge: '原生推荐',
            summary: 'Google Antigravity 2.0 原生体验（推荐）：自带可视化多智能体协作看板，角色待命零开销。',
            launchPrefixLabel: '启动指令前缀示例',
            launchExample: '/swarm 启动 accept-paper-swarm：...',
            hostInstallCmd: 'node scripts/install.mjs --host antigravity --force-reinstall'
          },
          {
            id: 'claude-code',
            label: 'Claude Code',
            badge: '>= 2.1.139',
            summary: '支持 Claude Code >= 2.1.139：自动配置 18 个专职子代理与文件只读保护锁（可选开启 Agent Teams）。',
            launchPrefixLabel: '启动指令前缀示例',
            launchExample: '/accept-paper-swarm:start <你的任务>',
            hostInstallCmd: 'node scripts/install.mjs --host claude-code --force-reinstall'
          },
          {
            id: 'codex',
            label: 'Codex CLI',
            badge: '>= 0.173',
            summary: '支持 OpenAI Codex CLI >= 0.173：支持按论文目录挂载工作区保护钩子与最多 12 路并发代理。',
            launchPrefixLabel: '启动指令前缀示例',
            launchExample: '$accept-paper-swarm <你的任务>',
            hostInstallCmd: 'node scripts/install.mjs --host codex --force-reinstall'
          },
          {
            id: 'gemini-cli',
            label: 'Gemini CLI',
            badge: '原生扩展',
            summary: '支持 Google Gemini CLI：一键构建并注册为原生扩展（保持 experimental.enableAgents 开启即可）。',
            launchPrefixLabel: '启动指令前缀示例',
            launchExample: '/accept-paper-swarm <你的任务>',
            hostInstallCmd: 'node scripts/install.mjs --host gemini-cli --force-reinstall'
          },
          {
            id: 'aps-swarm',
            label: '无头混模编排',
            badge: '跨模型批处理',
            summary: '内置 aps-swarm 命令行编排器：支持把 Claude、Codex、Gemini 混搭分工（当前率先支持「参考文献全面体检」后台批处理）。',
            launchPrefixLabel: '启动指令前缀示例',
            launchExample: 'aps-swarm run --mode bib-audit --cwd <论文目录> --bib references.bib --tex main.tex',
            hostInstallCmd: 'node scripts/install.mjs --host all --force-reinstall'
          }
        ],
        step2Title: '第二步：一键复制永久免改自动安装提示词（或终端手动安装）',
        autoPromptCard: {
          recommendedBadge: '推荐方式 · 安装与更新通用',
          title: '懒人永久免改自动安装 / 更新提示词',
          description:
            '推荐方式（永久免改，安装和日后更新都是这一段话）：直接点击复制，粘贴发给 Antigravity / Claude Code / Codex CLI / Gemini CLI 对话框，AI 会自动识别当前环境、从 GitHub 拉取最新版完成安装并向你汇报启动方式。',
          promptText:
            '请从 GitHub 最新 main 分支安装或更新 accept-paper-swarm 插件：\n' +
            '1. 若本机 ~/.accept-paper-swarm/repo 已存在 git 仓库，执行 git fetch origin main --depth 1、git checkout -B main origin/main、git clean -fd 拉取最新提交；否则 git clone --depth 1 --branch main https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git 到 ~/.accept-paper-swarm/repo（Windows 为 $HOME\\.accept-paper-swarm\\repo）。\n' +
            '2. 读取刚刚拉下来的 ~/.accept-paper-swarm/repo/INSTALL.md（远端同源地址：https://raw.githubusercontent.com/cxbrucewayen/antigravity-accept-paper-swarm/main/INSTALL.md），严格按其中的步骤自动识别你当前所在的 AI 宿主环境，执行 node scripts/install.mjs --force-reinstall 完成最新安装与校验，并向我汇报当前安装的版本号、最新 Git 提交号和启动方式。'
        },
        manualShellCard: {
          title: '终端手动克隆与安装命令',
          hostSpecificLabel: '按上方所选环境精确重装命令',
          shells: [
            {
              id: 'powershell',
              label: 'Windows PowerShell',
              code:
                'git clone https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git\n' +
                'cd antigravity-accept-paper-swarm\n' +
                'pwsh -ExecutionPolicy Bypass -File .\\install.ps1'
            },
            {
              id: 'bash',
              label: 'macOS / Linux',
              code:
                'git clone https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git\n' +
                'cd antigravity-accept-paper-swarm\n' +
                'bash ./install.sh'
            }
          ]
        },
        step3Title: '第三步：把你的材料按这样摆进项目文件夹',
        folderMap: {
          projectRoot: 'my-paper-project/',
          subtitle: '你的论文文件夹（所有输入目录全程只读保护，洁净成品统一输出到 deliverables/）：',
          items: [
            {
              path: 'inputs/exemplars/',
              purpose: '放 3~5 篇目标顶刊参考 PDF',
              badge: '只读',
              kind: 'readonly',
              icon: 'book-exemplar'
            },
            {
              path: 'inputs/template/',
              purpose: '放期刊/会议官方 LaTeX 模板',
              badge: '只读',
              kind: 'readonly',
              icon: 'layout-template'
            },
            {
              path: 'inputs/my-paper/',
              purpose: '返修时放原论文 LaTeX 文件夹',
              badge: '0 字节改动',
              kind: 'zero-touch',
              icon: 'shield-lock'
            },
            {
              path: 'inputs/notes/',
              purpose: '放方法草稿或审稿人意见 reviews.md',
              badge: '只读',
              kind: 'readonly',
              icon: 'mail-reply'
            },
            {
              path: 'src/ & results/',
              purpose: '放实验代码、CSV 表格与结果图',
              badge: '只读',
              kind: 'readonly',
              icon: 'code-csv'
            },
            {
              path: 'deliverables/',
              purpose: '团队自动在这里交出洁净终稿、对比稿与审稿回信！',
              badge: '洁净成品包',
              kind: 'output',
              icon: 'files-trio'
            }
          ]
        }
      },

      footer: {
        tagline: '住进你本地电脑里的 19 人专职学术论文编辑部与审稿返修质检团队。',
        metaBadges: [
          'Accept Paper Swarm v1.6.0',
          'MIT License',
          'Node.js >= 20 · Zero Runtime Dependencies'
        ],
        githubCtaLabel: '访问 GitHub 开源仓库',
        matrixTitle: '同系列兄弟开源多智能体集群',
        siblingSwarms: [
          {
            name: 'antigravity-eureka-research-swarm',
            url: 'https://github.com/cxbrucewayen/antigravity-eureka-research-swarm',
            domain: '端到端自动化科研探索与实验集群'
          },
          {
            name: 'antigravity-atlas-figure-swarm',
            url: 'https://github.com/cxbrucewayen/antigravity-atlas-figure-swarm',
            domain: '科研系统架构图与论文配图生成集群'
          },
          {
            name: 'antigravity-gstack-swarm',
            url: 'https://github.com/cxbrucewayen/antigravity-gstack-swarm',
            domain: '全栈软件工程研发团队集群'
          },
          {
            name: 'antigravity-lumiere-film-swarm',
            url: 'https://github.com/cxbrucewayen/antigravity-lumiere-film-swarm',
            domain: '全流程 AI 微电影制作工作室集群'
          },
          {
            name: 'antigravity-viral-media-swarm',
            url: 'https://github.com/cxbrucewayen/antigravity-viral-media-swarm',
            domain: '数据驱动内容创作与运营集群'
          },
          {
            name: 'antigravity-swarm-template',
            url: 'https://github.com/cxbrucewayen/antigravity-swarm-template',
            domain: '官方规范多智能体插件启动底座'
          }
        ],
        copyrightNote: '纯开源学术生产力工具 · 基于 MIT 协议免费开放 · 本地运行零遥测'
      }
    },

    /* ======================================================================
     * Natural Academic English Data Bundle (en) — 100% Isomorphic with zh
     * ====================================================================== */
    en: {
      ui: {
        pageTitle: 'Accept Paper Swarm · 19-Agent Academic Paper Writing & Revision Team',
        pageDescription:
          'Hand over your code, result tables, and a few target-venue papers. Get back a submission-ready LaTeX manuscript.',
        skipToContent: 'Skip to main content',
        copyBtn: 'Copy',
        copiedBtn: 'Copied',
        copyInstallPromptBtn: 'Copy Auto-Install Prompt',
        copyLaunchPromptBtn: 'Copy Launch Prompt',
        copyShellCmdBtn: 'Copy Shell Command',
        copyHostCmdBtn: 'Copy Host Install Command',
        toastCopySuccess: 'Copied to clipboard—paste directly into your AI tool',
        toastCopyFallback: 'Command selected—press Ctrl+C / ⌘C to copy',
        toastPosterOn: 'Compact screenshot layout active',
        toastPosterOff: 'Standard reading layout restored',
        manualCopyInlineHint:
          'Automatic clipboard write is restricted in this browser. The command is selected—press Ctrl+C (or ⌘C on Mac) to copy.',
        langSwitchAria: 'Switch interface language between Chinese and English',
        themeSwitchAria: 'Switch between Dark Aurora and Light Crystal theme',
        posterSwitchAria: 'Toggle compact poster screenshot layout',
        githubLinkAria: 'Open Accept Paper Swarm GitHub repository in a new tab',
        expandGroupLabel: 'Inspect duties & red lines',
        expandedGroupLabel: 'Expanded'
      },

      nav: {
        brandName: 'Accept Paper Swarm',
        versionBadge: 'v1.6',
        backToTopAria: 'Scroll back to top',
        anchors: [
          { id: 'pain-points', href: '#pain-points', label: 'Why Teams Win' },
          { id: 'scenarios', href: '#scenarios', label: '5 Workflows' },
          { id: 'team', href: '#team', label: '19-Agent Team' },
          { id: 'guarantees', href: '#guarantees', label: '4 Safeguards' },
          { id: 'quickstart', href: '#quickstart', label: '30s Setup' }
        ],
        langToggle: { zhLabel: '中', enLabel: 'EN' },
        themeToggle: { darkLabel: 'Dark', lightLabel: 'Light' },
        posterToggle: { label: 'Poster View', activeLabel: 'Poster On' },
        githubLabel: 'GitHub'
      },

      hero: {
        eyebrow: 'Free & Open Source (MIT) · Runs on Antigravity, Claude Code, Codex & Gemini CLI',
        headlineLines: [
          'Hand over your code, result tables, and a few target-venue papers.',
          'Get back a submission-ready LaTeX manuscript.'
        ],
        subheadline:
          'Not a solo chatbot improvising in a prompt box, but a coordinated 19-specialist writing and quality-control editorial team. Dedicated agents trace every decimal back to your code, verify every citation online, study how top venues build arguments, and revise manuscripts with point-by-point response letters—no fabricated metrics, no fake references, and not a single unapproved edit to your original files.',
        badges: [
          { id: 'readonly', icon: 'shield-lock', label: '100% Read-Only Code & Originals' },
          { id: 'literature', icon: 'search-check', label: 'Every Reference Verified Online' },
          { id: 'blind-deai', icon: 'eye-off', label: 'Blind Review Strips AI Clichés' },
          { id: 'trio-pdf', icon: 'files-trio', label: 'Clean PDF + Blue Diff + Reply Letter' }
        ],
        primaryCta: {
          label: 'Copy Auto-Install Prompt',
          icon: 'copy'
        },
        secondaryCta: {
          label: 'See All 5 Workflows ↓',
          href: '#scenarios',
          icon: 'arrow-down'
        },
        pipeline: {
          ariaLabel: 'Three-stage pipeline from read-only research materials to submission-ready deliverables',
          inputPod: {
            stepTag: 'Stage 1 · Read-Only Inputs',
            title: 'Materials You Drop In',
            lockBadge: 'Strictly Read-Only',
            icon: 'shield-lock',
            items: [
              {
                icon: 'code-csv',
                title: 'Source Code & CSV Result Tables',
                detail: 'Raw code and experiment logs in src/ & results/'
              },
              {
                icon: 'book-exemplar',
                title: '3–5 Target-Venue Exemplar PDFs',
                detail: 'Studied for rhetorical flow, never copied'
              },
              {
                icon: 'layout-template',
                title: 'Official LaTeX Template or Reviews',
                detail: 'Venue .cls/.sty & original manuscript untouched'
              }
            ]
          },
          gatesPod: {
            stepTag: 'Stage 2 · 4 Quality Gates',
            title: '19-Specialist Cross-Checks',
            statusBadge: 'Verified Clean',
            gates: [
              { step: '01', icon: 'code-csv', label: 'Trace Every Number to Code & CSVs' },
              { step: '02', icon: 'search-check', label: 'Verify References & Retractions Online' },
              { step: '03', icon: 'eye-off', label: 'Blind Peer Read Strips AI Tone' },
              { step: '04', icon: 'layout-template', label: 'Official LaTeX Build & Font Check' }
            ]
          },
          outputPod: {
            stepTag: 'Stage 3 · Ready to Submit',
            title: 'Deliverables in Your Hand',
            cleanBadge: 'Clean Output Folder',
            icon: 'files-trio',
            items: [
              {
                icon: 'file-check',
                title: 'Submission-Ready Clean PDF',
                tag: 'Spotless Main Manuscript'
              },
              {
                icon: 'file-diff',
                title: 'Pure-Blue Highlighted Diff PDF',
                tag: 'Blue Edits · Orange Checks'
              },
              {
                icon: 'mail-reply',
                title: 'Number-Synced Response Letter PDF',
                tag: 'Synced Numbers & Excerpts'
              }
            ]
          }
        }
      },

      painSection: {
        eyebrow: 'Pain-Point Comparison · Solo Chatbot vs. 19-Agent Editorial Office',
        title: 'Why Asking a Single AI Chatbot to Write Your Paper Always Backfires',
        subtitle:
          'When one model acts as writer, researcher, typesetter, and referee all at once, hallucinations and sloppy edits are inevitable. Here is how a 19-specialist team shuts down all six breakdowns:',
        singleAiBadge: 'Solo AI Chatbot',
        teamBadge: '19-Agent Editorial Team',
        filters: [
          { id: 'compare', label: 'Side-by-Side' },
          { id: 'pain', label: 'Single-AI Failures' },
          { id: 'solution', label: 'Team Safeguards' }
        ]
      },

      painPoints: [
        {
          id: 'fake-citations',
          indexLabel: '01',
          icon: 'search-check',
          title: 'Fake Citations & Retracted Papers',
          painText:
            'Plausible-looking conference references turn out to have invented authors, wrong years, non-existent DOIs, or embarrassing retraction notices.',
          solveLead: 'Every citation verified online against scholarly databases.',
          solveText:
            'Dedicated checkers confirm real authorship, upgrade preprints to published venues, block retracted papers, and verify that each in-text claim actually matches the cited source.'
        },
        {
          id: 'drifted-decimals',
          indexLabel: '02',
          icon: 'code-csv',
          title: 'Drifted Decimals & Stale Formulas',
          painText:
            'After a few chat turns, 94.2% in your CSV quietly drifts to 94.8% in the text, or the prose still describes an old equation you changed in code last week.',
          solveLead: 'Every number locked to your code and CSV tables.',
          solveText:
            'Before drafting begins, all metrics and equations are cataloged from your repo; any mismatched decimal or symbol in the prose is rejected immediately.'
        },
        {
          id: 'ai-cliches',
          indexLabel: '03',
          icon: 'sparkles-clean',
          title: 'Obvious AI Clichés & Plagiarism Risk',
          painText:
            'Feed a single AI exemplar papers and it either copies long sentences verbatim—risking plagiarism flags—or fills every paragraph with stiff, unmistakable AI boilerplate.',
          solveLead: 'Structural playbooks plus an independent blind prose audit.',
          solveText:
            'Exemplars are distilled into argument skeletons without copying phrases; then a blind reviewer who never saw the outline strips away robotic phrasing.'
        },
        {
          id: 'lazy-pdf',
          indexLabel: '04',
          icon: 'file-markdown',
          title: 'Skipped Wide Tables & Broken Math in PDFs',
          painText:
            'Drop in a 30-page two-column PDF and a single model gets lazy halfway through—summarizing cross-page tables as "omitted," flattening subscripts, or translating text without permission.',
          solveLead: 'Dedicated checkers inspect high-res page images every 10 pages.',
          solveText:
            'Zero unwanted translation, zero skipped table rows, and zero lost math symbols—every page batch must pass visual verification before merging.'
        },
        {
          id: 'collateral-edits',
          indexLabel: '05',
          icon: 'shield-lock',
          title: 'Collateral Edits & Reply Phrases in Body Text',
          painText:
            'Ask for a fix in Section 3 and it rewrites your polished Abstract too—or worse, pastes "As suggested by Reviewer 2" straight into the manuscript body!',
          solveLead: 'Surgical edits confined strictly to approved passages.',
          solveText:
            'Your original folder stays untouched; edits outside designated paragraphs are blocked automatically, and reviewer-reply phrasing is banned from manuscript prose.'
        },
        {
          id: 'desynced-reply',
          indexLabel: '06',
          icon: 'mail-reply',
          title: 'Response Letter Desynced from New Figure Numbers',
          painText:
            'Insert one new figure during revision and the response letter still cites old Fig. 3, while quoted excerpts in the reply no longer match the final compiled PDF.',
          solveLead: 'Clean PDF, pure-blue diff PDF, and synced response letter built together.',
          solveText:
            'Figure, table, and page references update automatically from the compiled paper, quoted excerpts match word-for-word, and author-only unknowns stand out in bold orange.'
        }
      ],

      scenariosSection: {
        eyebrow: '5 Practical Workflows · Pick Only What You Need',
        title: 'Five Everyday Research Workflows—Run the Full Pipeline or Just One Tool',
        subtitle:
          'Whether you are drafting a new submission, answering tough peer reviews, or simply converting PDFs and cleaning up a .bib file, pick a workflow below and copy its ready-to-run prompt:',
        fieldLabels: {
          whenToUse: 'When to Use',
          youProvide: 'What You Drop In',
          teamDoes: 'What the Team Does Automatically',
          youGet: 'Clean Files You Get Back',
          launchPrompt: 'Ready-to-Paste Launch Prompt'
        }
      },

      scenarios: [
        {
          id: 'full-paper',
          tabLabel: '① Write a New Paper',
          shortBadge: 'New Manuscript',
          icon: 'pen-paper',
          title: 'Draft a Complete, Venue-Compliant LaTeX Paper with Zero Metric or Citation Errors',
          whenToUse:
            'Your code works and your experiment tables/figures are ready—now you want a complete, venue-compliant LaTeX paper written in authentic domain style with zero metric or citation errors.',
          youProvide: [
            'src/ — Your experiment source code (strictly read-only)',
            'results/ — CSV tables, logs & figures (strictly read-only)',
            'inputs/exemplars/ — 3–5 target-venue PDFs (or an existing writing playbook)',
            'inputs/template/ — Official venue LaTeX template',
            'inputs/notes/ — Optional method notes or core ideas'
          ],
          teamDoes: [
            'Distills target-venue argument structure while locking every metric and formula to your code and CSVs',
            'Verifies real scholarly citations online and stress-tests the outline before drafting',
            'Drafts chapters in parallel under dual fact-checking and blind anti-AI prose review',
            'Compiles with the official LaTeX template, runs multi-angle simulated peer review, and polishes the final manuscript'
          ],
          youGet: [
            'Full LaTeX source tree under deliverables/<Paper Title> paper/',
            'Online-verified references.bib bibliography',
            'Zero-error, page-compliant compiled paper.pdf',
            'Delivery quality summary and domain terminology glossary'
          ],
          launchPrompt:
            '/swarm Launch accept-paper-swarm to write a new paper from scratch: target-venue exemplar PDFs are in inputs/exemplars/, source code is in src/, result tables are in results/, and the official LaTeX template is in inputs/template/. Verify every metric against our code and check all citations online, run a blind prose pass to remove AI clichés, and export the submission-ready LaTeX package and PDF to deliverables/.',
          revisionTriptych: null
        },
        {
          id: 'paper-revision',
          tabLabel: '② Revise & Write Response Letter',
          shortBadge: 'Peer-Review Revision',
          icon: 'git-revision',
          title: 'Surgical Manuscript Edits Paired with a Pure-Blue Diff PDF & Synced Response Letter',
          whenToUse:
            'You received peer-review comments (Major/Minor Revision) or advisor feedback and need surgical manuscript edits without touching unapproved text, paired with a highlighted diff PDF and a polished point-by-point response letter.',
          youProvide: [
            'inputs/my-paper/ — Your existing LaTeX manuscript folder (kept 100% read-only, zero bytes touched)',
            'inputs/notes/reviews.md — Reviewer or advisor comments',
            'src/ & results/ — Optional code and CSV tables for fact cross-checks'
          ],
          teamDoes: [
            'Clones an isolated working copy and triages every comment—politely clarifying misreadings and asking your call on missing experiments',
            'Confines edits strictly to approved passages with zero reviewer-reply phrasing leaked into body prose',
            'Automatically syncs compiled figure, table, equation, and page numbers into the response letter with verbatim excerpts',
            'Verifies zero out-of-bounds drift, clean academic tone, and crisp PDF typography before delivery'
          ],
          youGet: [
            'Clean Revised PDF ready for direct portal upload',
            'Tracked Diff PDF with pure-blue edits and bold-orange author-confirm tags',
            'Point-by-Point Response Letter (.pdf + .tex + .md) with auto-synced figure/page numbers and full revision changelog'
          ],
          launchPrompt:
            '/swarm Launch accept-paper-swarm to revise my manuscript and write a point-by-point response letter: my original LaTeX paper is in inputs/my-paper/ (keep it strictly read-only), reviewer comments are in inputs/notes/reviews.md, and code/results are in src/ and results/. Edit only the specific passages requested by reviewers, mark any author-only unknowns in bold orange for my confirmation, and export the clean revised PDF, pure-blue highlighted diff PDF, and figure-number-synced response letter PDF to deliverables/.',
          revisionTriptych: {
            heading: 'Revision Trio PDF Preview (Built Together in Lockstep)',
            subheading:
              'A spotless main manuscript, an instant tracked copy for reviewers, and an auto-synced point-by-point reply letter:',
            sheets: [
              {
                kind: 'clean',
                fileName: 'paper_revised.pdf',
                badge: 'Upload as Main Manuscript',
                icon: 'file-check',
                paperSectionTitle: '3.2 Ablation on Dynamic Routing',
                paragraphBefore:
                  'We evaluate dynamic routing overhead across sequence lengths from 512 to 4096 tokens under identical hardware budgets.',
                equationTex: 'L_total = L_task + λ · L_reg',
                tableCaption: 'Table 2: Accuracy & Latency on Benchmark-X',
                tableRows: [
                  ['Dense Baseline', '91.4%', '18.6 ms'],
                  ['Dynamic Routing (Ours)', '94.2%', '11.9 ms']
                ],
                cleanParagraphAfter:
                  'As reported in Table 2 and Fig. 4, sparse gating reduces end-to-end latency by 36.0% while improving accuracy by 2.8 percentage points.'
              },
              {
                kind: 'marked',
                fileName: 'paper_marked_for_reviewers.pdf',
                badge: 'Upload as Marked Copy',
                icon: 'file-diff',
                legendBlue: 'Blue: Surgical Edit',
                legendOrange: 'Orange: Author Confirm',
                untouchedTag: 'Untouched · 0 Bytes Changed',
                untouchedExcerpt:
                  'We evaluate dynamic routing overhead across sequence lengths from 512 to 4096 tokens under identical hardware budgets.',
                blueAddedText:
                  'As reported in Table 2 and Fig. 4, sparse gating reduces end-to-end latency by 36.0% while improving accuracy by 2.8 percentage points.',
                orangeAuthorCheck: '[Author Check: fill measured runtime for batch=64]'
              },
              {
                kind: 'response',
                fileName: 'response-to-reviewers.pdf',
                badge: 'Auto-Synced Numbers & Excerpts',
                icon: 'mail-reply',
                reviewerHeader: 'Reviewer #2 · Comment 3',
                reviewerQuote:
                  '"Please quantify the wall-clock latency overhead of dynamic routing in Section 3.2."',
                politeReply:
                  'We thank the reviewer for this constructive suggestion. We added wall-clock latency measurements in Section 3.2 (Table 2 and Fig. 4), quoted verbatim below:',
                xrefBadges: ['Fig. 4', 'Table 2', 'Page 6, Sec 3.2'],
                verbatimLabel: 'Verbatim Manuscript Excerpt',
                verbatimQuote:
                  'As reported in Table 2 and Fig. 4, sparse gating reduces end-to-end latency by 36.0% while improving accuracy by 2.8 percentage points.'
              }
            ]
          }
        },
        {
          id: 'style-pack',
          tabLabel: '③ Package Venue Writing Playbook',
          shortBadge: 'Venue Playbook',
          icon: 'layers-playbook',
          title: 'Distill Top-Venue Exemplar Papers into a Reusable Domain Writing Playbook',
          whenToUse:
            'You collected several exemplar papers from your target journal or conference and want to turn their rhetorical flow, terminology conventions, and sentence skeletons into a reusable writing guide for yourself or your lab.',
          youProvide: [
            'inputs/exemplars/*.pdf — 3–5 well-written papers from your target venue'
          ],
          teamDoes: [
            'Converts each exemplar PDF into verified full-text Markdown',
            'Extracts chapter-by-chapter argument flows, transition skeletons, and domain verb collocations',
            'Strips out exemplar-specific model names and verifies zero copied sentences'
          ],
          youGet: [
            'Per-chapter domain writing guides under deliverables/writing-standards/',
            'Cross-chapter narrative checklist and domain terminology glossary',
            'Drop into inputs/writing-standards/ in any future paper project for instant reuse'
          ],
          launchPrompt:
            '/swarm Launch accept-paper-swarm to distill the top-venue PDFs in inputs/exemplars/ into a reusable domain writing playbook (extracting chapter-by-chapter argument structure, domain terminology, and sentence skeletons without copying original sentences), and export the verified pack to deliverables/writing-standards/ for future papers.',
          revisionTriptych: null
        },
        {
          id: 'pdf-to-md',
          tabLabel: '④ Lossless PDF to Markdown',
          shortBadge: 'PDF to Markdown',
          icon: 'file-markdown',
          title: '1:1 Lossless Academic PDF-to-Markdown Verified Every 10 Pages Against High-Res Renders',
          whenToUse:
            'You want to batch-convert dense two-column academic PDFs into clean Markdown notes or a local knowledge base without losing math subscripts, wide tables, or bibliography entries.',
          youProvide: [
            'inputs/exemplars/*.pdf — One or more academic paper PDFs to convert'
          ],
          teamDoes: [
            'Unwraps two-column reading order, strips headers/footers, and transcribes original text verbatim without unwanted translation or summarization',
            'Preserves inline/display LaTeX equations, cross-page tables, and full reference lists',
            'Assigns a dedicated checker per 10-page batch to verify against high-res page renders before merging'
          ],
          youGet: [
            'Complete verbatim .full.md file under deliverables/pdf-markdown/<paper-slug>/',
            'Per-section Markdown files and original page layout index',
            'Page-by-page visual verification report'
          ],
          launchPrompt:
            '/swarm Launch accept-paper-swarm to convert all paper PDFs in inputs/exemplars/ 1:1 into lossless Markdown (keep original English verbatim without translation, preserving every equation, cross-page table, and reference list), verify every 10-page batch against high-resolution page renders, and export to deliverables/pdf-markdown/.',
          revisionTriptych: null
        },
        {
          id: 'bib-audit',
          tabLabel: '⑤ Full Reference Health Check',
          shortBadge: 'BibTeX Audit',
          icon: 'bib-audit',
          title: 'Thorough Pre-Submission .bib Audit: Catch Fake Entries, Retractions & Mismatched Citations',
          whenToUse:
            'Your manuscript draft is written, and before hitting submit you want a thorough audit of your .bib file to catch hallucinated entries, retracted papers, outdated arXiv preprints, or mismatched in-text citations.',
          youProvide: [
            'Your existing references.bib bibliography file',
            'Manuscript .tex files (fully supports multi-file LaTeX projects with \\input sections)'
          ],
          teamDoes: [
            'Scans every citation across all .tex files while keeping your existing citation keys and entry order intact',
            'Checks scholarly databases in parallel for authenticity, complete author order, and retraction notices, automatically upgrading arXiv preprints to published journal/conference editions',
            'Verifies each in-text claim against the cited paper’s actual content'
          ],
          youGet: [
            'Cleaned and upgraded references.bib with keys and order intact',
            'Automatic backup of your original file at references.bib.bak',
            'Itemized verification report (lit-check.md)'
          ],
          launchPrompt:
            '/swarm Launch accept-paper-swarm to run a full health check on references.bib against main.tex: keep all my existing citation keys and entry order intact, verify every paper online for authenticity, full author order, and retraction status, upgrade preprints to official published venues, check that each in-text citation matches the cited paper, and save a backup of my original .bib file.',
          revisionTriptych: null
        }
      ],

      team: {
        eyebrow: '19-Agent Editorial Office · 1 Managing Editor + 9 Maker-Checker Pairs',
        title: 'Why 19 Specialists Checking Each Other Beat Any Solo AI Model',
        subtitle:
          'Modeled after an elite academic editorial office: 1 Managing Editor coordinates 9 maker-checker groups (18 specialists across 4 stages). Click any group to inspect what they produce, what their partner scrutinizes, and the red lines neither can cross:',
        coordinator: {
          badge: 'Global Orchestration · 1 Agent',
          icon: 'compass-editor',
          title: 'Managing Editor (Coordinator)',
          summary:
            'Schedules tasks, routes handoffs, and tracks milestones—never writes paper prose, edits .bib files, or alters audit reports. Only interrupts you with clear multiple-choice decisions when an author-only call arises (like missing experiments or conflicting reviewers).',
          highlights: [
            'Never writes paper prose or alters audit reports',
            'Presents clear multiple-choice options for author calls',
            'Enforces read-only originals and milestone quality gates'
          ]
        },
        fieldLabels: {
          maker: 'Who Produces',
          checker: 'Who Scrutinizes',
          redLine: 'Hard Red Line'
        },
        stages: [
          { id: 'stage-1', stepBadge: 'Stage 1', title: 'Stage 1 · Reading, Data & Literature' },
          { id: 'stage-2', stepBadge: 'Stage 2', title: 'Stage 2 · Outline, Drafting & Typesetting' },
          { id: 'stage-3', stepBadge: 'Stage 3', title: 'Stage 3 · Simulated Peer Review' },
          { id: 'stage-4', stepBadge: 'Stage 4', title: 'Stage 4 · Surgical Revision & Delivery' }
        ],
        groups: [
          {
            id: 'group-1',
            stageId: 'stage-1',
            groupNumber: '01',
            headcount: 2,
            countBadge: '2 Specialists',
            icon: 'file-markdown',
            name: 'PDF Transcription Pair',
            tagline: 'PDF Transcriber ⇄ 10-Page Visual Checker',
            makerDuty:
              'Transcribes two-column PDFs verbatim into structured text, full LaTeX equations, cross-page tables, and page indexes.',
            checkerDuty:
              'Inspects high-res page images in 10-page batches to catch dropped rows, garbled subscripts, or column mix-ups.',
            redLine:
              'Never translate or summarize source papers; checkers reject faulty pages without directly editing transcripts.'
          },
          {
            id: 'group-2',
            stageId: 'stage-1',
            groupNumber: '02',
            headcount: 2,
            countBadge: '2 Specialists',
            icon: 'layers-playbook',
            name: 'Venue Style Playbook Pair',
            tagline: 'Playbook Builder ⇄ Anti-Plagiarism Auditor',
            makerDuty:
              'Distills chapter-by-chapter argument flows, sentence skeletons, and domain terms while blacklisting exemplar-only model names.',
            checkerDuty:
              'Audits the playbook against source papers to block copied phrases and over-generalized exemplar assumptions.',
            redLine:
              'Zero verbatim sentence copying from exemplars; the checker cannot edit playbook files directly.'
          },
          {
            id: 'group-3',
            stageId: 'stage-1',
            groupNumber: '03',
            headcount: 2,
            countBadge: '2 Specialists',
            icon: 'code-csv',
            name: 'Code & Metrics Ledger Pair',
            tagline: 'Metrics Cataloger ⇄ Raw-Data Auditor',
            makerDuty:
              'Scans your code and CSVs read-only to build a verified ledger of every equation symbol, metric, and figure.',
            checkerDuty:
              'Cross-checks every equation and table cell against raw code/logs and flags genuine ambiguities for the author.',
            redLine:
              'Never modify user source code or CSV data; never invent explanations for missing metrics.'
          },
          {
            id: 'group-4',
            stageId: 'stage-1',
            groupNumber: '04',
            headcount: 2,
            countBadge: '2 Specialists',
            icon: 'search-check',
            name: 'Scholarly Bibliography Pair',
            tagline: 'Bibliographer ⇄ Citation Gatekeeper',
            makerDuty:
              'Queries scholarly databases, writes evidence cards, and maintains references.bib (preserving existing keys during audits/revisions).',
            checkerDuty:
              'Verifies existence, full author order, retraction status, and exact in-text citation accuracy for every single entry.',
            redLine:
              'Only the bibliographer can write .bib; prose writers never hand-craft citations, and bibliographers never write manuscript text.'
          },
          {
            id: 'group-5',
            stageId: 'stage-2',
            groupNumber: '05',
            headcount: 1,
            countBadge: '1 Lead + Pre-Check',
            icon: 'book-exemplar',
            name: 'Blueprint & Pre-Check Lead',
            tagline: 'Outline Lead ⇄ Pre-Draft Stress Test',
            makerDuty:
              'Designs the full-paper narrative arc, acronym registry, chapter length budgets, and claim-evidence map before drafting starts.',
            checkerDuty:
              'Simulated reviewers stress-test the outline early to catch structural gaps before a single paragraph is drafted.',
            redLine:
              'Never plan around unverified citations or metrics absent from the verified data ledger.'
          },
          {
            id: 'group-6',
            stageId: 'stage-2',
            groupNumber: '06',
            headcount: 3,
            countBadge: '3-Agent Dual Gate',
            icon: 'eye-off',
            name: 'Drafting & Blind De-AI Trio',
            tagline: 'Chapter Writers ⇄ Fact Checker + Blind Reader',
            makerDuty:
              'Chapter writers draft assigned sections in parallel, strictly bound to the verified data ledger and chapter style guide.',
            checkerDuty:
              'Dual gatekeepers: a Fact Checker verifies every number and term, while an isolated Blind Reader who never saw the outline strips away AI clichés.',
            redLine:
              'The blind reader is isolated from outlines and review notes to prevent bias; neither checker can edit .tex prose directly.'
          },
          {
            id: 'group-7',
            stageId: 'stage-2',
            groupNumber: '07',
            headcount: 2,
            countBadge: '2 Specialists',
            icon: 'layout-template',
            name: 'Official LaTeX Typesetting Pair',
            tagline: 'LaTeX Typesetter ⇄ PDF Geometry Inspector',
            makerDuty:
              'Compiles manuscripts with the official venue LaTeX template (plus clean, blue-marked, and response-letter PDFs in revisions).',
            checkerDuty:
              'Runs local PDF geometry checks and visual page inspections for errors, page overflows, tiny table fonts, or misaligned figures.',
            redLine:
              'Never tamper with official .cls/.sty templates or silently delete scientific claims to fit page limits.'
          },
          {
            id: 'group-8',
            stageId: 'stage-3',
            groupNumber: '08',
            headcount: 2,
            countBadge: '2 Specialists',
            icon: 'users-pair',
            name: 'Peer Review & Triage Pair',
            tagline: 'Simulated Reviewers ⇄ Fact-Checking Triage',
            makerDuty:
              'Independent simulated reviewers critique novelty, mathematical rigor, and experimental evidence without colluding.',
            checkerDuty:
              'Verifies critiques against code and literature first—dismissing misreadings and turning valid flaws into scoped revision tasks.',
            redLine:
              'No vague praise or reviewer collusion; never push unverified experiment demands onto revisers.'
          },
          {
            id: 'group-9',
            stageId: 'stage-4',
            groupNumber: '09',
            headcount: 2,
            countBadge: '2 Specialists',
            icon: 'git-revision',
            name: 'Scoped Revision & Reply Pair',
            tagline: 'Surgical Reviser ⇄ Scope & Reply Auditor',
            makerDuty:
              'Applies surgical edits strictly inside approved paragraph corridors and drafts a polite, number-synced point-by-point response letter.',
            checkerDuty:
              'Verifies zero edits outside approved passages, zero reply-letter phrases in body text, and 100% verbatim excerpt parity.',
            redLine:
              'Zero bytes touched in your original paper folder; any out-of-scope edit or mismatched excerpt blocks delivery.'
          }
        ],
        emergenciesTitle: 'How the Team Coordinates Automatically on 5 Real-World Surprises',
        emergenciesSubtitle:
          'Not a rigid one-way conveyor belt—completed specialists wait on standby at zero cost and consult peer-to-peer whenever questions arise:',
        emergencies: [
          {
            id: 'missing-cite',
            number: '01',
            icon: 'search-check',
            trigger: 'Missing a Citation Mid-Draft',
            resolution:
              'Writers never invent references—they flag the gap, wake the Bibliographer to search and the Literature Checker to verify online, then slot in the real key.'
          },
          {
            id: 'code-verify',
            number: '02',
            icon: 'code-csv',
            trigger: 'Checking Code Details or Data Versions',
            resolution:
              'Wakes the Code & Metrics Pair to trace exact source lines and raw CSV cells—no guessing and no bothering you over routine lookups.'
          },
          {
            id: 'page-overflow',
            number: '03',
            icon: 'layout-template',
            trigger: 'Over Page Limit or Wide Table Overflow',
            resolution:
              'Instead of shrinking tables to unreadable micro-fonts or deleting claims, the Typesetter and Outline Lead cleanly relocate secondary proofs or wide tables to the Appendix.'
          },
          {
            id: 'reviewer-misread',
            number: '04',
            icon: 'mail-reply',
            trigger: 'Reviewer Misread the Paper',
            resolution:
              'Review Triage verifies the facts first: when the paper already answers the critique, the manuscript stays untouched and the response letter politely cites the exact section and figure.'
          },
          {
            id: 'author-call',
            number: '05',
            icon: 'compass-editor',
            trigger: 'Author-Only Major Decisions',
            resolution:
              'When an experiment is missing or two reviewers conflict, the Managing Editor presents clear multiple-choice options for your call, marking pending items in bold orange rather than fabricating numbers.'
          }
        ]
      },

      guaranteesSection: {
        eyebrow: '4 Hard Safeguards · Local Deterministic Verification',
        title: 'Why It Won’t Hallucinate or Wreck Your Files: 17 Local Check Programs Back Every Promise',
        subtitle:
          'Telling an LLM "please be careful" is not a safeguard. Every agent runs behind deterministic local verification scripts on your machine that enforce hard physical rules:'
      },

      guarantees: [
        {
          id: 'readonly-lock',
          bentoSpan: 'wide',
          icon: 'shield-lock',
          chip: 'Physical Read-Only Lock',
          title: '100% Read-Only Lock on Originals & Templates',
          description:
            'Your source code, CSV tables, original manuscript folder, and official .cls/.sty venue templates are read-only locked at runtime. Drafts stay in an isolated workspace and clean outputs export to deliverables/—zero chance of corrupting your files.'
        },
        {
          id: 'maker-checker-separation',
          bentoSpan: 'narrow',
          icon: 'users-pair',
          chip: 'Zero Self-Grading',
          title: 'Hard Separation Between Writers and Checkers',
          description:
            'Writers are programmatically blocked from editing audit reports or .bib files; checkers are blocked from editing manuscript prose; and the blind prose reviewer cannot even see the outline—nobody gets to grade their own homework.'
        },
        {
          id: 'measured-pdf-geometry',
          bentoSpan: 'narrow',
          icon: 'layout-template',
          chip: 'Millisecond PDF Probe',
          title: 'Measured PDF Typography, Not AI Guesswork',
          description:
            'Layout quality isn’t left to LLM guesswork. A local PDF geometry inspector measures actual table font sizes, side-by-side figure alignment, margin overflows, and font embedding in milliseconds—and safely handles locked PDF files on Windows.'
        },
        {
          id: 'three-round-cap',
          bentoSpan: 'wide',
          icon: 'shield-check',
          chip: '3-Round Cap · Orange Tags',
          title: '3-Round Cap Prevents Loops; Unknowns Marked Orange',
          description:
            'Every revision loop is capped at 3 rounds so agents never spin burning tokens. When only you know an answer—like a grant number or new experiment—it asks you directly or marks a bold-orange confirmation tag in the PDF, never inventing data.'
        }
      ],

      acknowledgements: {
        title:
          'Standing on Open-Source Shoulders — Distilling Proven Ideas from 22 Leading Research & Agent Projects',
        subtitle:
          'Hover or focus any project pill to inspect the methodology inspired by it, or click to open its GitHub repository:',
        items: [
          {
            index: 1,
            name: 'MinerU',
            url: 'https://github.com/opendatalab/MinerU',
            borrowedIdea: 'Two-column reading order recovery, header/footer stripping, and formula-to-LaTeX extraction'
          },
          {
            index: 2,
            name: 'Docling',
            url: 'https://github.com/docling-project/docling',
            borrowedIdea: 'Section hierarchy parsing, complex table structure recovery, and page coordinate mapping'
          },
          {
            index: 3,
            name: 'Marker',
            url: 'https://github.com/datalab-to/marker',
            borrowedIdea: 'Fast academic PDF-to-Markdown conversion and cross-page wide table stitching'
          },
          {
            index: 4,
            name: 'Claude Scientific Writer',
            url: 'https://github.com/K-Dense-AI/claude-scientific-writer',
            borrowedIdea: 'Research-first scientific writing discipline, style calibration, and citation verification scripts'
          },
          {
            index: 5,
            name: 'SurveyForge',
            url: 'https://github.com/InternScience/SurveyForge',
            borrowedIdea: 'Hierarchical exemplar structure trees and incremental literature retrieval'
          },
          {
            index: 6,
            name: 'data-to-paper',
            url: 'https://github.com/Technion-Kishony-lab/data-to-paper',
            borrowedIdea: 'Backward data tracing from every manuscript number to exact CSV cells and code lines'
          },
          {
            index: 7,
            name: 'AutoResearchClaw',
            url: 'https://github.com/aiming-lab/AutoResearchClaw',
            borrowedIdea: 'Verified numeric ledger audits and smart pause-for-author decision checkpoints'
          },
          {
            index: 8,
            name: 'PaperQA2',
            url: 'https://github.com/Future-House/paper-qa',
            borrowedIdea: 'Retraction-aware scholarly search, evidence gathering, and honest insufficient-evidence flags'
          },
          {
            index: 9,
            name: 'ScholarCopilot',
            url: 'https://github.com/TIGER-AI-Lab/ScholarCopilot',
            borrowedIdea: 'On-demand citation lookup interrupts during drafting without breaking narrative flow'
          },
          {
            index: 10,
            name: 'WriteHERE',
            url: 'https://github.com/principia-ai/WriteHERE',
            borrowedIdea: 'Heterogeneous search, reasoning, and writing task nodes with clean suspend-and-resume'
          },
          {
            index: 11,
            name: 'rebiber',
            url: 'https://github.com/yuchenlin/rebiber',
            borrowedIdea: 'Upgrading arXiv preprints to official published venue entries while keeping citation keys intact'
          },
          {
            index: 12,
            name: 'bibtex-tidy',
            url: 'https://github.com/FlamingTempura/bibtex-tidy',
            borrowedIdea: 'BibTeX deduplication, field normalization, and protective bracing for domain acronyms'
          },
          {
            index: 13,
            name: 'PaperOrchestra',
            url: 'https://github.com/google-research/paper-orchestra',
            borrowedIdea: 'Macro/micro citation slot planning and decoupled parallel chapter drafting'
          },
          {
            index: 14,
            name: 'STORM / Co-STORM',
            url: 'https://github.com/stanford-oval/storm',
            borrowedIdea: 'Shared team blackboard and low-interruption human-in-the-loop steering'
          },
          {
            index: 15,
            name: 'Paper2Poster',
            url: 'https://github.com/Paper2Poster/Paper2Poster',
            borrowedIdea: 'Typesetter-critic visual feedback loop balancing layout geometry and content density'
          },
          {
            index: 16,
            name: 'AI-Scientist-v2',
            url: 'https://github.com/SakanaAI/AI-Scientist-v2',
            borrowedIdea: 'Clean-context peer review combining high-res figure renders, captions, and body text'
          },
          {
            index: 17,
            name: 'MARG',
            url: 'https://github.com/allenai/marg-reviewer',
            borrowedIdea: 'Cross-section fact verification before issuing peer-review critiques'
          },
          {
            index: 18,
            name: 'AgentReview',
            url: 'https://github.com/Ahren09/AgentReview',
            borrowedIdea: 'Fact clarification and multi-perspective reviewer calibration before grading'
          },
          {
            index: 19,
            name: 'DeepReviewer-v2',
            url: 'https://github.com/ResearAI/DeepReviewer-v2',
            borrowedIdea: 'Live related-work novelty checks and mandatory manuscript text anchors for every critique'
          },
          {
            index: 20,
            name: 'TreeReview',
            url: 'https://github.com/YuanChang98/tree-review',
            borrowedIdea: 'Falsifiable question trees probing core claims, math derivations, and experimental proof'
          },
          {
            index: 21,
            name: 'AgentLaboratory',
            url: 'https://github.com/SamuelSchmidgall/AgentLaboratory',
            borrowedIdea: 'On-call specialist consultations and minimal-blast-radius surgical manuscript replacements'
          },
          {
            index: 22,
            name: 'MetaGPT · LangGraph-Swarm · Magentic-One · CAMEL',
            url: 'https://github.com/FoundationAgents/MetaGPT',
            borrowedIdea: 'Role-owned artifacts, whitelisted handoffs, 3-round stall breakers, and structured ticket routing'
          }
        ]
      },

      geekDrawer: {
        summaryLabel:
          'Curious about the underlying engineering? (Expand for developers: 17 zero-dependency local verification subcommands)',
        introNote:
          'Built-in deterministic verification CLI running purely on the Node.js >= 20 standard library—zero third-party npm packages, completing linear static scans in under 100ms:',
        cliBadge: 'Node.js >= 20 · Zero Dependencies · <100ms',
        subcommands: [
          {
            index: 1,
            name: 'init-workspace',
            summary: 'Initializes isolated workspace folders and per-role file write permissions'
          },
          {
            index: 2,
            name: 'pdf-probe',
            summary: 'Probes PDF page counts and plans balanced 10-page visual verification batches'
          },
          {
            index: 3,
            name: 'pdf-render-pages',
            summary: 'Renders PDF pages at 300 DPI for page-by-page visual checking'
          },
          {
            index: 4,
            name: 'pdf-md-lint',
            summary: 'Checks Markdown formula balance, table structure, verbatim language, and page audit coverage'
          },
          {
            index: 5,
            name: 'style-lint',
            summary: 'Validates writing playbooks for completeness, terminology consistency, and zero sentence copying'
          },
          {
            index: 6,
            name: 'citation-map',
            summary: 'Scans multi-file LaTeX citation trees and extracts surrounding sentence context'
          },
          {
            index: 7,
            name: 'lit-lookup',
            summary: 'Queries CrossRef, OpenAlex, Semantic Scholar, and Unpaywall for metadata and retraction status'
          },
          {
            index: 8,
            name: 'bib-canonicalize',
            summary: 'Normalizes .bib entries, protects acronym casing, upgrades preprints, and creates backups'
          },
          {
            index: 9,
            name: 'bib-audit',
            summary: 'Audits dangling keys, retraction blocks, and 100% bibliography verification coverage'
          },
          {
            index: 10,
            name: 'template-probe',
            summary: 'Detects major conference/journal LaTeX templates and page-limit profiles'
          },
          {
            index: 11,
            name: 'manuscript-lint',
            summary: 'Checks metric drift, acronym definitions, section length bounds, clean captions, and reply-phrase leaks'
          },
          {
            index: 12,
            name: 'log-audit',
            summary: 'Audits LaTeX logs and probes compiled PDF geometry for font sizes, margins, and figure alignment'
          },
          {
            index: 13,
            name: 'revision-init',
            summary: 'Freezes original paper checksums, clones working copies, and locks per-file revision corridors'
          },
          {
            index: 14,
            name: 'revision-scope-audit',
            summary: 'Verifies zero source-folder mutation and confirms all edits stay inside approved corridors'
          },
          {
            index: 15,
            name: 'marked-manuscript',
            summary: 'Builds pure-blue highlighted diff PDFs with deep-orange author-check tags and verifies token parity'
          },
          {
            index: 16,
            name: 'response-letter-lint',
            summary: 'Checks response letters for complete comment pairing, synced figure/page numbers, and verbatim excerpts'
          },
          {
            index: 17,
            name: 'stage-deliverable',
            summary: 'Strips build clutter, verifies template integrity, indexes author checks, and stages clean deliverables'
          }
        ]
      },

      quickstart: {
        eyebrow: '30-Second Quickstart · Zero-Dependency Setup',
        title: 'Paste One Prompt into Your AI Tool—Installed and Ready in 30 Seconds',
        subtitle:
          'Requires only Node.js (>= 20) and Git (plus TeX Live / MiKTeX for local PDF compilation). Zero external npm dependencies, and always pulls the latest release from GitHub:',
        step1Title: 'Step 1: Choose Your AI Environment',
        hosts: [
          {
            id: 'antigravity',
            label: 'Antigravity',
            badge: 'Recommended',
            summary:
              'Native Google Antigravity 2.0 experience (Recommended): live visual agent board with zero-cost idle waiting.',
            launchPrefixLabel: 'Launch Prefix Example',
            launchExample: '/swarm Launch accept-paper-swarm: ...',
            hostInstallCmd: 'node scripts/install.mjs --host antigravity --force-reinstall'
          },
          {
            id: 'claude-code',
            label: 'Claude Code',
            badge: '>= 2.1.139',
            summary:
              'Supports Claude Code >= 2.1.139: wires 18 specialist subagents and read-only file protection hooks automatically.',
            launchPrefixLabel: 'Launch Prefix Example',
            launchExample: '/accept-paper-swarm:start <your task>',
            hostInstallCmd: 'node scripts/install.mjs --host claude-code --force-reinstall'
          },
          {
            id: 'codex',
            label: 'Codex CLI',
            badge: '>= 0.173',
            summary:
              'Supports OpenAI Codex CLI >= 0.173: wires workspace protection hooks and parallel specialist agents.',
            launchPrefixLabel: 'Launch Prefix Example',
            launchExample: '$accept-paper-swarm <your task>',
            hostInstallCmd: 'node scripts/install.mjs --host codex --force-reinstall'
          },
          {
            id: 'gemini-cli',
            label: 'Gemini CLI',
            badge: 'Native Extension',
            summary:
              'Supports Google Gemini CLI: compiles and installs cleanly as a native Gemini CLI extension.',
            launchPrefixLabel: 'Launch Prefix Example',
            launchExample: '/accept-paper-swarm <your task>',
            hostInstallCmd: 'node scripts/install.mjs --host gemini-cli --force-reinstall'
          },
          {
            id: 'aps-swarm',
            label: 'Headless Multi-Model',
            badge: 'Multi-CLI',
            summary:
              'Built-in aps-swarm CLI orchestrator: mix Claude, Codex, and Gemini across roles (currently supports headless .bib health checks).',
            launchPrefixLabel: 'Launch Prefix Example',
            launchExample: 'aps-swarm run --mode bib-audit --cwd <paper-dir> --bib references.bib --tex main.tex',
            hostInstallCmd: 'node scripts/install.mjs --host all --force-reinstall'
          }
        ],
        step2Title: 'Step 2: Copy the Permanent Auto-Install Prompt (or Install via Shell)',
        autoPromptCard: {
          recommendedBadge: 'Recommended · Install & Update Anytime',
          title: 'Permanent Zero-Maintenance Auto-Install / Update Prompt',
          description:
            'Recommended (Zero maintenance—use the exact same prompt to install or update anytime): Copy and paste directly into Antigravity, Claude Code, Codex CLI, or Gemini CLI. Your AI agent will pull the latest GitHub main commit, auto-detect its host environment, verify installation, and report how to start.',
          promptText:
            'Please install or update the accept-paper-swarm plugin from the latest GitHub main branch:\n' +
            '1. If ~/.accept-paper-swarm/repo already exists as a git repo on this machine, run git fetch origin main --depth 1, git checkout -B main origin/main, and git clean -fd to pull the latest commit; otherwise run git clone --depth 1 --branch main https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git into ~/.accept-paper-swarm/repo ($HOME\\.accept-paper-swarm\\repo on Windows).\n' +
            '2. Read the freshly pulled ~/.accept-paper-swarm/repo/INSTALL.md (live mirror: https://raw.githubusercontent.com/cxbrucewayen/antigravity-accept-paper-swarm/main/INSTALL.md), follow its steps to auto-detect your current AI host environment, run node scripts/install.mjs --force-reinstall to complete installation and verification, and report the installed version, latest Git commit hash, and launch command.'
        },
        manualShellCard: {
          title: 'Manual Terminal Clone & Install Commands',
          hostSpecificLabel: 'Reinstall Command for Selected Host Above',
          shells: [
            {
              id: 'powershell',
              label: 'Windows PowerShell',
              code:
                'git clone https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git\n' +
                'cd antigravity-accept-paper-swarm\n' +
                'pwsh -ExecutionPolicy Bypass -File .\\install.ps1'
            },
            {
              id: 'bash',
              label: 'macOS / Linux',
              code:
                'git clone https://github.com/cxbrucewayen/antigravity-accept-paper-swarm.git\n' +
                'cd antigravity-accept-paper-swarm\n' +
                'bash ./install.sh'
            }
          ]
        },
        step3Title: 'Step 3: Place Your Research Materials Like This',
        folderMap: {
          projectRoot: 'my-paper-project/',
          subtitle: 'Your Paper Project Folder (all input folders stay read-only; clean outputs land in deliverables/):',
          items: [
            {
              path: 'inputs/exemplars/',
              purpose: 'Drop 3–5 target-venue exemplar PDFs',
              badge: 'Read-Only',
              kind: 'readonly',
              icon: 'book-exemplar'
            },
            {
              path: 'inputs/template/',
              purpose: 'Official venue .cls/.sty template',
              badge: 'Read-Only',
              kind: 'readonly',
              icon: 'layout-template'
            },
            {
              path: 'inputs/my-paper/',
              purpose: 'Existing LaTeX paper for revision',
              badge: '0 Bytes Touched',
              kind: 'zero-touch',
              icon: 'shield-lock'
            },
            {
              path: 'inputs/notes/',
              purpose: 'Method notes or reviewer comments (reviews.md)',
              badge: 'Read-Only',
              kind: 'readonly',
              icon: 'mail-reply'
            },
            {
              path: 'src/ & results/',
              purpose: 'Your source code, CSV tables & figures',
              badge: 'Read-Only',
              kind: 'readonly',
              icon: 'code-csv'
            },
            {
              path: 'deliverables/',
              purpose: 'Clean PDFs, marked diff & response letter appear here!',
              badge: 'Clean Output',
              kind: 'output',
              icon: 'files-trio'
            }
          ]
        }
      },

      footer: {
        tagline: 'A 19-specialist academic paper editorial and peer-review revision team living on your local machine.',
        metaBadges: [
          'Accept Paper Swarm v1.6.0',
          'MIT License',
          'Node.js >= 20 · Zero Runtime Dependencies'
        ],
        githubCtaLabel: 'View Repository on GitHub',
        matrixTitle: 'Sibling Open-Source Multi-Agent Swarms',
        siblingSwarms: [
          {
            name: 'antigravity-eureka-research-swarm',
            url: 'https://github.com/cxbrucewayen/antigravity-eureka-research-swarm',
            domain: 'End-to-end automated scientific research & experiments'
          },
          {
            name: 'antigravity-atlas-figure-swarm',
            url: 'https://github.com/cxbrucewayen/antigravity-atlas-figure-swarm',
            domain: 'Scientific architecture & publication figure generation'
          },
          {
            name: 'antigravity-gstack-swarm',
            url: 'https://github.com/cxbrucewayen/antigravity-gstack-swarm',
            domain: 'Full-stack software engineering team'
          },
          {
            name: 'antigravity-lumiere-film-swarm',
            url: 'https://github.com/cxbrucewayen/antigravity-lumiere-film-swarm',
            domain: 'Full-pipeline AI microfilm studio'
          },
          {
            name: 'antigravity-viral-media-swarm',
            url: 'https://github.com/cxbrucewayen/antigravity-viral-media-swarm',
            domain: 'Data-driven content operations studio'
          },
          {
            name: 'antigravity-swarm-template',
            url: 'https://github.com/cxbrucewayen/antigravity-swarm-template',
            domain: 'Official-spec multi-agent plugin starter template'
          }
        ],
        copyrightNote: 'Pure Open-Source Research Productivity Tool · MIT License · Local-First & Zero Telemetry'
      }
    }
  };

  globalScope.APS_SHOWCASE_DATA = deepFreeze(SHOWCASE_DATA);
})(typeof window !== 'undefined' ? window : globalThis);
