<template>
  <div class="publishing-factory" ref="containerRef">
    <!-- ★★★★★ 控制台 ★★★★★ -->
    <div class="control-console">
      <div class="console-left">
        <button class="btn-console primary" @click="startChronicling" :disabled="isChronicling || !outlineLoaded">
          📝 开始批次
        </button>
        <button v-if="hasResumableChapters" class="btn-console" @click="resumeChronicling" :disabled="isChronicling" style="background:rgba(16,185,129,0.15);color:#10b981;border-color:#10b981">
          ▶️ 继续批次
        </button>
        <button class="btn-console" @click="rewriteFromChapter" :disabled="isChronicling || chapters.length === 0">
          ✏️ 从第
          <input v-model.number="rewriteStartChapter" type="number" min="1" class="inline-num" style="width:40px" @click.stop />
          章重写
        </button>
        <button class="btn-console danger" @click="resetPublishing" :disabled="isChronicling">
          🔄 重置
        </button>
        <button class="btn-console" @click="exportToDocx('all')" :disabled="chapters.length === 0" style="background:rgba(59,130,246,0.15);color:#3b82f6;border-color:#3b82f6">
          📄 导出全部DOCX
        </button>
        <button class="btn-console" @click="exportToDocx('single')" :disabled="chapters.length === 0" style="background:rgba(59,130,246,0.15);color:#3b82f6;border-color:#3b82f6">
          📄 导出单章
        </button>
        <button class="btn-console" @click="exportToDocx('tomato-docx')" :disabled="chapters.length === 0" style="background:rgba(239,68,68,0.15);color:#ef4444;border-color:#ef4444">
          🍅 导出番茄DOCX
        </button>
        <button class="btn-console" @click="exportToDocx('tomato-txt')" :disabled="chapters.length === 0" style="background:rgba(239,68,68,0.15);color:#ef4444;border-color:#ef4444">
          🍅 导出番茄TXT
        </button>
        <span class="export-meta" style="display:inline-flex;align-items:center;gap:6px;margin-left:8px">
          <span style="font-size:12px;color:var(--text-secondary)">笔名</span>
          <input v-model="projectStore.authorName" type="text" placeholder="笔名" style="width:90px;padding:4px 8px;font-size:12px;background:var(--bg-tertiary);border:1px solid var(--border);border-radius:4px;color:var(--text)" />
        </span>
        <button class="btn-console" @click="runContinuityGuardAll" :disabled="isChronicling || chapters.length < 2 || isGuardRunning" style="background:rgba(168,85,247,0.15);color:#a855f7;border-color:#a855f7">
          <span v-if="isGuardRunning" class="guard-spinner">⏳</span>
          <span v-else>🔍</span>
          <span v-if="isGuardRunning">排序检查中...</span>
          <span v-else>排序检查</span>
        </button>
        <span v-if="guardProgress" class="guard-status">{{ guardProgress }}</span>
        <!-- ★ 实时暂停/继续/停止 -->
        <button v-if="isChronicling && !isPaused" class="btn-console" @click="togglePause" style="background:rgba(251,191,36,0.15);color:#f59e0b;border-color:#f59e0b;margin-left:8px">
          ⏸ 暂停
        </button>
        <button v-if="isChronicling && isPaused" class="btn-console" @click="togglePause" style="background:rgba(16,185,129,0.15);color:#10b981;border-color:#10b981;margin-left:8px">
          ▶️ 继续
        </button>
        <button v-if="isChronicling" class="btn-console danger" @click="stopChronicling" style="margin-left:4px">
          ⏹ 停止
        </button>
      </div>
      <div class="console-right">
        <span class="console-stat">📊 {{ chroniclerProgress }}</span>
        <span class="console-stat" style="margin-left:12px" v-if="auditStatus">{{ auditStatus }}</span>
        <span v-if="isPaused" class="console-stat paused-indicator" style="margin-left:12px;color:#f59e0b">⏸ 已暂停</span>
        <!-- ★ 覆盖度进度条 -->
        <div class="coverage-bar-mini" style="margin-left:12px">
          <span class="coverage-label">大纲</span>
          <div class="coverage-track">
            <div class="coverage-fill" :style="{ width: coveragePercent + '%' }" :class="{ done: coveragePercent >= 92 }"></div>
          </div>
          <span class="coverage-pct">{{ coveragePercent }}%</span>
        </div>
      </div>
    </div>

    <!-- ★★★★★ 三栏区域 ★★★★★ -->
    <div class="factory-layout">
      <!-- 左栏：进度总览 + 章节列表 + 伏笔 -->
      <div class="left-panel" :style="{ width: sizes[0] + '%' }" ref="leftPanelRef">
        <!-- ★ 进度总览 -->
        <div class="sub-panel" style="flex:0 0 auto" data-sub="overview">
          <div class="panel-header">
            <h3>📊 进度总览</h3>
          </div>
          <div class="overview-grid">
            <div class="overview-item">
              <span class="ov-num approved-num">{{ approvedChapters.length }}</span>
              <span class="ov-label">已通过</span>
            </div>
            <div class="overview-item">
              <span class="ov-num pending-num">{{ pendingChapters.length }}</span>
              <span class="ov-label">待审</span>
            </div>
            <div class="overview-item">
              <span class="ov-num fs-num">{{ pendingForeshadowings.length }}</span>
              <span class="ov-label">伏笔</span>
            </div>
            <div class="overview-item">
              <span class="ov-num coverage-num" :class="{ done: coveragePercent >= 92 }">{{ coveragePercent }}%</span>
              <span class="ov-label">覆盖</span>
            </div>
          </div>
        </div>
        <div class="sub-resize-handle" @mousedown="startSubDrag($event, $el.previousElementSibling, $el.nextElementSibling)"></div>

        <!-- ★ 统一章节列表 -->
        <div class="sub-panel" style="flex:1" data-sub="chapters">
          <div class="panel-header">
            <h3>📄 章节</h3>
            <span class="panel-count">{{ chapters.length }} 章<span v-if="validChapterPlans.length > 0"> · 细纲{{ validChapterPlans.length }}章</span></span>
          </div>
          <div class="chapter-list">
            <div v-for="ch in chapters" :key="ch.index" class="chapter-item" :class="{ active: selectedChapter?.index === ch.index, approved: ch.status === 'approved', under_review: ch.status === 'under_review', forced: !!ch.forcedApproval }" @click="selectChapter(ch)">
              <div class="ch-header">
                <span class="ch-num">第{{ ch.index + 1 }}章</span>
                <span class="ch-status" :class="ch.status">{{ ch.status === 'approved' ? (ch.forcedApproval ? '✋' : '✅') : ch.status === 'under_review' ? '🔍' : ch.status === 'needs_review' ? '⚠️' : '⏳' }}</span>
                <span v-if="ch.forcedApproval" class="ch-forced-tag" :title="'强制通过（' + ch.forcedApproval.reason + '）— 请人工复核'">待复核</span>
              </div>
              <div class="ch-title">{{ ch.title || '未命名' }}</div>
              <div class="ch-meta">
                <span>{{ ch.content.length }}字</span>
                <!-- ★ 按章成本 -->
                <span
                  v-if="projectStore.chapterCostAt(ch.index)"
                  class="ch-cost"
                  :title="`共 ${projectStore.chapterCostAt(ch.index)!.calls} 次调用，累计 ${projectStore.chapterCostAt(ch.index)!.tokens.toLocaleString()} token`"
                >¥{{ projectStore.chapterCostAt(ch.index)!.cost.toFixed(4) }}</span>
                <button v-if="ch.status === 'pending' && ch.content.length > 0" class="btn-approve-mini" @click.stop="forceApprove(ch)">✅ 通过</button>
                <!-- ★ 版本对比：仅在有 previousContent 时显示 -->
                <button v-if="ch.previousContent" class="btn-diff-mini" @click.stop="openDiffModal(ch)" title="对比旧版本">对比</button>
                <!-- ★ 章节操作菜单：任何有内容/有细纲的章节都能开启 -->
                <button v-if="ch.content.length > 0 || ch.plan" class="btn-menu-mini" @click.stop="toggleActionMenu(ch.index)" :title="'章节操作'">⋯</button>
                <!-- ★ 人工介入按钮（审核卡住时显示） -->
                <button v-if="pendingIntervention?.chapterIndex === ch.index" class="btn-intervene-mini force" @click.stop="handleIntervention(ch.index, 'force')">✅ 强制通过</button>
                <button v-if="pendingIntervention?.chapterIndex === ch.index" class="btn-intervene-mini rewrite" @click.stop="handleIntervention(ch.index, 'rewrite')">🔄 重写</button>
                <button v-if="pendingIntervention?.chapterIndex === ch.index" class="btn-intervene-mini edit" @click.stop="openEditModal(ch.index)">✏️ 修改后通过</button>
              </div>
              <!-- ★ 章节操作菜单展开 -->
              <div v-if="openActionMenu === ch.index" class="ch-action-menu" @click.stop>
                <button v-if="ch.plan" class="ch-action-btn" @click="rewriteFromPlan(ch)">从细纲重写<span class="ch-action-hint">清空正文，让史官按现有细纲重跑</span></button>
                <button v-if="ch.content.length > 0" class="ch-action-btn" @click="polishCurrentDraft(ch)">润色当前草稿<span class="ch-action-hint">保留正文，请编辑做精修去 AI 味</span></button>
                <button class="ch-action-btn" @click="openEditModal(ch.index); openActionMenu = null">手工编辑<span class="ch-action-hint">直接改正文并保存</span></button>
                <button v-if="ch.plan" class="ch-action-btn" @click="sendBackToPlanning(ch)">退回细纲<span class="ch-action-hint">清空细纲和正文，重回细纲师</span></button>
                <button class="ch-action-btn cancel" @click="openActionMenu = null">取消</button>
              </div>
              <!-- ★ 细纲缩略 -->
              <div v-if="ch.plan" class="ch-plan-hint">
                {{ ch.plan.scenes?.length || 0 }}场景 · {{ ch.plan.pace }}节奏
              </div>
            </div>
            <div v-if="chapters.length === 0" class="empty-hint">暂无章节</div>
          </div>
        </div>
        <div class="sub-resize-handle" @mousedown="startSubDrag($event, $el.previousElementSibling, $el.nextElementSibling)"></div>

        <!-- ★ 伏笔追踪（增强可视化） -->
        <div class="sub-panel" style="flex:0 0 auto; max-height:200px" data-sub="foreshadow">
          <div class="panel-header">
            <h3>🔍 伏笔追踪</h3>
            <span class="panel-count">{{ foreshadowings.length }} 条</span>
          </div>
          <div class="foreshadowing-list">
            <div v-for="fs in foreshadowings" :key="fs.id" class="fs-item" :class="fs.status">
              <div class="fs-header">
                <span class="fs-id">{{ fs.id }}</span>
                <span class="fs-status-tag" :class="fs.status">{{ fs.status === 'pending' ? '🌿 已埋' : '✅ 已收' }}</span>
              </div>
              <div class="fs-content">{{ fs.content }}</div>
              <div class="fs-timeline">
                <span class="fs-place">第{{ fs.placedChapter + 1 }}章埋</span>
                <span class="fs-arrow">→</span>
                <span v-if="fs.resolvedChapter != null" class="fs-resolve">第{{ fs.resolvedChapter + 1 }}章收</span>
                <span v-else class="fs-plan">计划第{{ (fs.plannedResolveChapter || 0) + 1 }}章收</span>
              </div>
            </div>
            <div v-if="foreshadowings.length === 0" class="empty-hint">暂无伏笔</div>
          </div>
        </div>

        <!-- ★ 全文细纲总览 -->
        <div class="sub-panel" style="flex:1 1 0; min-height:80px; overflow-y:auto">
          <div class="panel-header" @click="showFullPlan = !showFullPlan" style="cursor:pointer">
            <h3>📋 全文细纲</h3>
            <span v-if="planGenPhase" class="streaming-badge">⚡ {{ planGenStatus }}</span>
            <span v-if="planAnalysisResult" class="panel-count">{{ planAnalysisResult.targetChapters }}章 / {{ (planAnalysisResult.targetWords / 10000).toFixed(0) }}万字</span>
            <span v-else class="panel-count">{{ validChapterPlans.length }} 章</span>
            <span class="toggle-icon">{{ showFullPlan ? '▼' : '▶' }}</span>
          </div>
          <!-- ★ 分析结果 -->
          <div v-if="planAnalysisResult" class="analysis-result-box">
            <div class="analysis-reason">{{ planAnalysisResult.reason }}</div>
          </div>
          <!-- ★ 骨架结果 -->
          <div v-if="skeletonResults.length > 0" class="skeleton-results-box">
            <div class="skeleton-header">🦴 骨架（{{ skeletonResults.length }}章）</div>
            <div class="skeleton-list">
              <div v-for="(sk, ski) in skeletonResults" :key="ski" class="skeleton-item">
                <span class="sk-num">{{ ski + 1 }}</span>
                <span class="sk-title">{{ sk.title }}</span>
                <span class="sk-pace" :class="sk.pace">{{ sk.pace }}</span>
              </div>
            </div>
          </div>
          <!-- ★ 展开进度可视化 -->
          <div v-if="expandProgress.length > 0" class="expand-progress-box">
            <div class="expand-header">📊 展开进度</div>
            <div v-for="ep in expandProgress" :key="ep.actIndex" class="expand-act-item">
              <span class="expand-status">
                <span v-if="ep.status === 'done'">✅</span>
                <span v-else-if="ep.status === 'expanding'">⏳</span>
                <span v-else-if="ep.status === 'failed'">⚠️</span>
                <span v-else>⏸</span>
              </span>
              <span class="expand-act-title">第{{ ep.actIndex + 1 }}卷「{{ ep.actTitle }}」</span>
              <span class="expand-act-count">
                <template v-if="ep.status === 'done'">{{ ep.expandedPlans }}/{{ ep.totalSkeletons }}章</template>
                <template v-else-if="ep.status === 'expanding'">展开中...</template>
                <template v-else-if="ep.status === 'failed'">{{ ep.error || '失败' }}</template>
                <template v-else>待展开</template>
              </span>
            </div>
            <div class="expand-total">共 {{ expandProgress.reduce((s, e) => s + e.expandedPlans, 0) }} / {{ expandProgress.reduce((s, e) => s + e.totalSkeletons, 0) }} 章</div>
          </div>
          <!-- ★ 细纲流式预览（只在骨架/一次性生成时显示原始流） -->
          <div v-if="isPlanStreaming && planGenPhase === '骨架'" class="plan-stream-preview">
            <div class="plan-stream-header">
              <span class="plan-stream-spinner">⏳</span>
              <span>{{ planGenStatus }} {{ planStreamContent.length.toLocaleString() }} 字符</span>
              <button v-if="lastDebugOutput" @click="showFullDebug = !showFullDebug" class="debug-toggle-btn">{{ showFullDebug ? '收起' : '展开原文' }}</button>
            </div>
            <pre class="plan-stream-content">{{ planStreamContent.slice(-3000) }}</pre>
            <div v-if="showFullDebug && lastDebugOutput" class="debug-output-panel">
              <div class="debug-section">
                <h4>🔴 原始输出 ({{ lastDebugOutput.raw.length.toLocaleString() }} 字符)</h4>
                <pre class="debug-pre">{{ lastDebugOutput.raw }}</pre>
              </div>
              <div class="debug-section">
                <h4>🟢 清洗后 ({{ lastDebugOutput.cleaned.length.toLocaleString() }} 字符)</h4>
                <pre class="debug-pre">{{ lastDebugOutput.cleaned }}</pre>
              </div>
              <div class="debug-section">
                <h4>🔵 JSON 提取结果</h4>
                <pre class="debug-pre">{{ lastDebugOutput.jsonMatch ? '✅ 匹配成功 (' + lastDebugOutput.jsonMatch.length.toLocaleString() + ' 字符)\n首200字: ' + lastDebugOutput.jsonMatch.slice(0, 200) + '\n末200字: ' + lastDebugOutput.jsonMatch.slice(-200) : '❌ 匹配失败' }}</pre>
              </div>
            </div>
          </div>
          <div v-if="showFullPlan" class="full-plan-list">
            <div v-for="(plan, pi) in validChapterPlans" :key="pi" class="full-plan-item" :class="{ active: currentChapterPlan === plan }" @click="chapters[pi] && selectChapter(chapters[pi])">
              <div class="fpi-header">
                <span class="fpi-num">{{ pi + 1 }}</span>
                <span class="fpi-title">{{ plan.title || '未命名' }}</span>
                <span v-if="plan.pace" class="fpi-pace" :class="plan.pace">{{ plan.pace }}</span>
              </div>
              <div class="fpi-meta">
                <span>🎬 {{ plan.scenes?.length || 0 }}场景</span>
                <span v-if="plan.target_words">📝 {{ plan.target_words }}字</span>
              </div>
              <div v-if="plan.hook" class="fpi-hook">🪝 {{ plan.hook }}</div>
              <div v-if="plan.scenes?.length" class="fpi-scenes">
                <div v-for="(sc, si) in plan.scenes" :key="si" class="fpi-scene">
                  <span class="fpi-scene-num">S{{ si + 1 }}</span>
                  <span class="fpi-scene-loc">{{ sc.location || '?' }}</span>
                  <span class="fpi-scene-act">{{ sc.action || '' }}</span>
                  <span v-if="sc.foreshadow_plant" class="fpi-fs-plant">🌿</span>
                  <span v-if="sc.foreshadow_resolve" class="fpi-fs-resolve">🔗</span>
                </div>
              </div>
            </div>
            <div v-if="allChapterPlans.length === 0 && !planGenPhase" class="empty-hint">点击「全部撰写」生成细纲</div>
          </div>
          <div class="sub-resize-handle" @mousedown="startSubDrag($event, $el.previousElementSibling, $el.nextElementSibling)"></div>
          <!-- ★ Agent 输出可视化 -->
          <div class="sub-panel" style="flex:1 1 0; min-height:80px; overflow-y:auto" data-sub="agent-output">
            <div class="panel-header" @click="showAgentOutputs = !showAgentOutputs" style="cursor:pointer">
              <h3>🔍 Agent 输出日志</h3>
              <span class="panel-count">{{ agentOutputs.length }}</span>
              <span class="toggle-icon">{{ showAgentOutputs ? '▼' : '▶' }}</span>
            </div>
            <div v-if="showAgentOutputs" class="agent-output-list">
              <div v-for="(ao, aoi) in agentOutputs" :key="aoi" class="agent-output-item" :class="{ success: ao.success, fail: !ao.success }">
                <div class="ao-header">
                  <span class="ao-time">{{ ao.time }}</span>
                  <span class="ao-agent">{{ ao.agent }}</span>
                  <span class="ao-phase">{{ ao.phase }}</span>
                  <span class="ao-chars">{{ ao.charCount.toLocaleString() }}字</span>
                  <span class="ao-status">{{ ao.success ? '✅' : '❌' }}</span>
                </div>
                <pre class="ao-content">{{ ao.content }}</pre>
              </div>
              <div v-if="agentOutputs.length === 0" class="empty-hint">暂无输出</div>
            </div>
          </div>
        </div>
      </div>

      <div class="resize-handle" @mousedown="onMouseDown(0, $event)"></div>

      <!-- 中栏：细纲卡 + 史官正文 -->
      <div class="center-panel" :style="{ width: sizes[1] + '%' }" ref="centerRef">
        <div class="panel-header">
          <h3 v-if="selectedChapter">{{ selectedChapter.title || '第' + (selectedChapter.index + 1) + '章' }}</h3>
          <h3 v-else>✍️ 史官初稿</h3>
          <span v-if="isChroniclerStreaming" class="streaming-badge">撰写中...</span>
          <span v-else-if="selectedChapter" class="word-count">{{ selectedChapter.content.length }}字</span>
        </div>

        <!-- ★ 细纲卡 -->
        <div v-if="currentChapterPlan" class="chapter-plan-card">
          <div class="plan-header">
            <span class="plan-badge">📋 细纲</span>
            <span class="plan-pace" :class="currentChapterPlan.pace">{{ currentChapterPlan.pace }}节奏</span>
            <span class="plan-words">目标{{ currentChapterPlan.target_words }}字</span>
          </div>
          <div v-if="currentChapterPlan.transition_in" class="plan-transition">
            🔗 衔接: {{ currentChapterPlan.transition_in }}
          </div>
          <div class="plan-scenes">
            <div v-for="(scene, si) in currentChapterPlan.scenes" :key="si" class="plan-scene">
              <div class="scene-header">
                <span class="scene-num">场景{{ si + 1 }}</span>
                <span class="scene-location">📍 {{ scene.location }}</span>
              </div>
              <div class="scene-detail">
                <div class="scene-row"><span class="scene-label">角色</span><span>{{ scene.characters.join(', ') || '—' }}</span></div>
                <div class="scene-row"><span class="scene-label">事件</span><span>{{ scene.action }}</span></div>
                <div class="scene-row"><span class="scene-label">对话</span><span>{{ scene.dialogue_hint || '—' }}</span></div>
                <div class="scene-row"><span class="scene-label">情绪</span><span>{{ scene.emotional_beat || '—' }}</span></div>
                <div v-if="scene.foreshadow_plant" class="scene-row fs-plant"><span class="scene-label">🌿 埋笔</span><span>{{ scene.foreshadow_plant }}</span></div>
                <div v-if="scene.foreshadow_resolve" class="scene-row fs-resolve"><span class="scene-label">🔗 收笔</span><span>{{ scene.foreshadow_resolve }}</span></div>
              </div>
            </div>
          </div>
          <div v-if="currentChapterPlan.hook" class="plan-hook">
            🪝 钩子: {{ currentChapterPlan.hook }}
          </div>
        </div>
        <div class="sub-resize-handle" @mousedown="startSubDrag($event, $el.previousElementSibling, $el.nextElementSibling)"></div>

        <!-- 史官正文 -->
        <div class="draft-content" ref="draftRef">
          <div v-if="selectedChapter" class="novel-text" v-html="formatNovelText(selectedChapter.content)"></div>
          <div v-else class="empty-hint">选择章节查看正文</div>
        </div>
      </div>

      <div class="resize-handle" @mousedown="onMouseDown(1, $event)"></div>

      <!-- 右栏：角色状态+情节线 / 编辑+监制 / 对抗日志（可拖动调整） -->
      <div class="right-panel" :style="{ width: sizes[2] + '%' }" ref="rightRef">
        <!-- ★ 上区：角色状态 + 情节线 -->
        <div class="status-row" :style="{ height: rightVSizes[0] + '%' }">
          <div class="status-card chars-card">
            <div class="panel-header">
              <h3>🎭 角色</h3>
              <span class="panel-count">{{ Object.keys(characterStates).length }}</span>
            </div>
            <div class="status-body">
              <div v-for="(state, name) in characterStates" :key="name" class="char-tag">
                <span class="char-name">{{ name }}</span>
                <span class="char-loc">📍{{ state.location }}</span>
                <span class="char-mood" :class="state.mood">{{ state.mood }}</span>
              </div>
              <div v-if="Object.keys(characterStates).length === 0" class="empty-hint-sm">暂无</div>
            </div>
          </div>

          <div class="status-card arcs-card">
            <div class="panel-header">
              <h3>📈 情节线</h3>
              <span class="panel-count">{{ plotArcs.length }}</span>
            </div>
            <div class="status-body">
              <div v-for="arc in plotArcs" :key="arc.name" class="arc-tag">
                <div class="arc-name">{{ arc.name }}</div>
                <div class="arc-progress">{{ arc.progress }}</div>
                <div class="arc-next">→ {{ arc.nextBeat }}</div>
              </div>
              <div v-if="plotArcs.length === 0" class="empty-hint-sm">暂无</div>
            </div>
          </div>
        </div>

        <div class="resize-handle-v" @mousedown="onRightVDown(0, $event)"></div>

        <!-- 中区：编辑意见 + 监制裁定 -->
        <div class="review-row" :style="{ height: rightVSizes[1] + '%' }">
          <div class="review-card editor-card">
            <div class="panel-header">
              <h3>✏️ 编辑</h3>
              <span class="agent-label editor">编辑</span>
              <span v-if="currentEditorFeedback?.score" class="score-badge" :class="currentEditorFeedback.score >= 75 ? 'pass' : 'fail'">{{ currentEditorFeedback.score }}</span>
            </div>
            <div class="review-body" ref="editorBodyRef">
              <div v-if="currentEditorFeedback" class="editor-feedback">
                <div v-if="currentEditorFeedback.verdict" class="verdict-tag" :class="currentEditorFeedback.verdict">
                  {{ currentEditorFeedback.verdict === 'pass' ? '✅ 通过' : '⚠️ 需修订' }}
                </div>
                <div v-if="currentEditorFeedback.criticism && currentEditorFeedback.criticism.length > 0">
                  <div v-for="(c, i) in currentEditorFeedback.criticism" :key="i" class="criticism-item">
                    <div class="crit-point">🔹 {{ c.point }}</div>
                    <div v-if="c.suggestion" class="crit-suggestion">💡 {{ c.suggestion }}</div>
                  </div>
                </div>
                <div v-if="currentEditorFeedback.praise" class="praise">🌟 {{ currentEditorFeedback.praise }}</div>
              </div>
              <div v-else class="empty-hint-sm">等待编辑反馈</div>
            </div>
          </div>

          <div class="review-card auditor-card">
            <div class="panel-header">
              <h3>🛡️ 监制</h3>
              <span class="agent-label auditor">监制</span>
            </div>
            <div class="review-body" ref="auditorBodyRef">
              <div v-if="currentAuditorFeedback">
                <div class="verdict-tag" :class="currentAuditorFeedback.verdict">
                  {{ currentAuditorFeedback.verdict === 'pass' ? '✅ 通过' : currentAuditorFeedback.verdict === 'veto' ? '🚫 否决' : '⚠️ 需修订' }}
                </div>
                <div class="auditor-checks">
                  <div class="check-item" v-if="currentAuditorFeedback.logicCheck"><span class="check-label">逻辑</span><span>{{ currentAuditorFeedback.logicCheck }}</span></div>
                  <div class="check-item" v-if="currentAuditorFeedback.oocCheck"><span class="check-label">OOC</span><span>{{ currentAuditorFeedback.oocCheck }}</span></div>
                  <div class="check-item" v-if="currentAuditorFeedback.continuityCheck && !currentAuditorFeedback.continuityCheck.includes('不适用')"><span class="check-label">衔接</span><span>{{ currentAuditorFeedback.continuityCheck }}</span></div>
                  <div class="check-item" v-if="currentAuditorFeedback.foreshadowingCheck"><span class="check-label">伏笔</span><span>{{ currentAuditorFeedback.foreshadowingCheck }}</span></div>
                </div>
                <div v-if="currentAuditorFeedback.aiFlattery" class="ai-warn">🤖 AI互夸</div>
                <div v-if="currentAuditorFeedback.severeFault" class="severe-warn">🚨 严重过失</div>
                <div v-if="currentAuditorFeedback.aiWritingSmell" class="ai-warn">🤢 AI味检测</div>
                <div v-if="currentAuditorFeedback.reason" class="auditor-reason">📋 {{ currentAuditorFeedback.reason }}</div>
              </div>
              <div v-else class="empty-hint-sm">等待监制裁定</div>
            </div>
          </div>
        </div>

        <div class="resize-handle-v" @mousedown="onRightVDown(1, $event)"></div>

        <!-- 下区：对抗日志 -->
        <div class="battle-log-panel" :style="{ height: rightVSizes[2] + '%' }">
          <div class="panel-header">
            <h3>⚔️ 对抗日志</h3>
            <span class="panel-count">{{ adversarialLog.length }} 条</span>
          </div>
          <div class="battle-log" ref="battleLogRef">
            <div v-for="entry in adversarialLog" :key="entry.id" class="timeline-item">
              <div class="tl-header">
                <span class="tl-icon">{{ entry.icon }}</span>
                <span class="tl-role">{{ entry.speaker }}</span>
                <span class="tl-round">{{ entry.chapterLabel }}</span>
                <span v-if="entry.round" class="tl-round">轮{{ entry.round }}</span>
              </div>
              <div class="tl-summary">{{ entry.summary }}</div>
              <div v-if="entry.hasActions" class="tl-actions">
                <button class="btn-action btn-accept" @click="acceptAudit(entry)" title="接受结果，继续下一章">✓ 接受</button>
                <button v-if="entry.verdict === 'revise'" class="btn-action btn-reject" @click="rejectAudit(entry)" title="拒绝修订，保持原样">✗ 拒绝修订</button>
                <button class="btn-action btn-manual" @click="manualEditChapter(entry)" title="手动修改章节内容">✏️ 手动修改</button>
              </div>
            </div>
            <div v-if="adversarialLog.length === 0" class="empty-hint">等待对抗开始...</div>
          </div>
        </div>
      </div>
    </div>


    <!-- ★ 撰写设置对话框 -->
    <div v-if="showWritingSettings" class="modal-overlay" @click.self="showWritingSettings = false">
      <div class="intervention-modal writing-settings-modal">
        <div class="modal-header">
          <h3>📝 撰写设置</h3>
          <button class="btn-close-modal" @click="showWritingSettings = false">✕</button>
        </div>
        <div class="modal-body">
          <div class="setting-item">
            <label>目标字数</label>
            <input type="number" v-model.number="writingSettings.targetWords" min="1000" max="10000" step="100" class="setting-input" />
          </div>
          <div class="profile-setting-note">
            <strong>创作中台画像</strong>
            <span>{{ studioProfileStatus }}</span>
          </div>
          <div class="setting-item">
            <label>生产范围</label>
            <select v-model="writingSettings.generationScope" class="setting-select">
              <option value="pilot">试写批次</option>
              <option value="next">继续下一批</option>
              <option value="full">全书连续</option>
            </select>
          </div>
          <div class="setting-item" v-if="writingSettings.generationScope !== 'full'">
            <label>{{ writingSettings.generationScope === 'pilot' ? '试写章数' : '本批章数' }}</label>
            <input type="number" v-model.number="writingSettings.batchChapters" min="1" max="100" step="1" class="setting-input" />
          </div>
          <div class="setting-item">
            <label>写作风格</label>
            <select v-model="writingSettings.writingStyle" class="setting-select">
              <option value="fast">快节奏</option>
              <option value="standard">标准</option>
              <option value="slow">慢热</option>
            </select>
          </div>
          <div class="setting-item">
            <label>
              <input type="checkbox" v-model="writingSettings.enableAiSmellDetection" />
              启用AI味检测
            </label>
          </div>
          <div class="setting-item">
            <label>
              <input type="checkbox" v-model="writingSettings.enableDialogueDriven" />
              启用对话驱动
            </label>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn-modal-cancel" @click="showWritingSettings = false">取消</button>
          <button class="btn-modal-confirm" @click="confirmWritingSettings">确认开始撰写</button>
        </div>
      </div>
    </div>

    <!-- ★ 人工介入对话框 -->
    <div v-if="pendingIntervention" class="modal-overlay" @click.self="dismissIntervention">
      <div class="intervention-modal">
        <div class="modal-header">
          <h3>⚠️ 审核卡住 — 人工介入</h3>
          <button class="btn-close-modal" @click="dismissIntervention">✕</button>
        </div>
        <div class="modal-body">
          <p class="intervention-reason">{{ pendingIntervention.reason }}</p>
          <div class="intervention-scores">
            <span class="score-badge" :class="pendingIntervention.editorScore >= 85 ? 'pass' : 'fail'">
              编辑: {{ pendingIntervention.editorScore }}分
            </span>
            <span class="score-badge" :class="pendingIntervention.auditorScore >= 85 ? 'pass' : 'fail'">
              监制: {{ pendingIntervention.auditorScore >= 85 ? '通过' : '不通过' }}
            </span>
          </div>
          <p class="intervention-tip">请选择处理方式：</p>
          <div class="intervention-actions">
            <button class="btn-intervene force" @click="handleIntervention(pendingIntervention.chapterIndex, 'force')">
              ✅ 强制通过
            </button>
            <button class="btn-intervene rewrite" @click="handleIntervention(pendingIntervention.chapterIndex, 'rewrite')">
              🔄 重写
            </button>
            <button class="btn-intervene edit" @click="openEditModal(pendingIntervention.chapterIndex)">
              ✏️ 修改后通过
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ★ 修改后通过编辑器 -->
    <div v-if="showEditModal" class="modal-overlay" @click.self="showEditModal = false">
      <div class="edit-modal">
        <div class="modal-header">
          <h3>✏️ 修改章节内容</h3>
          <button class="btn-close-modal" @click="showEditModal = false">✕</button>
        </div>
        <div class="modal-body">
          <textarea v-model="editModalContent" class="edit-textarea" rows="20" placeholder="请输入修改后的章节内容..."></textarea>
        </div>
        <div class="modal-footer">
          <button class="btn-modal-cancel" @click="showEditModal = false">取消</button>
          <button class="btn-modal-confirm" @click="confirmEditModal">确认通过</button>
        </div>
      </div>
    </div>

    <!-- ★ 版本对比 -->
    <ChapterDiffModal
      :open="diffChapter !== null"
      :chapter-title="diffChapter ? `第${diffChapter.index + 1}章 ${diffChapter.title}` : ''"
      :old-content="diffChapter?.previousContent ?? ''"
      :new-content="diffChapter?.content ?? ''"
      :old-timestamp="diffChapter?.previousSavedAt"
      @close="closeDiffModal"
      @rollback="rollbackChapter"
      @keep-new="keepNewVersion"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { useResizable, useResizableV } from '@/composables/useResizable'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { useAgentStream, filterThinkingContent } from '@/composables/useAgentStream'
import { invokeAgentStream } from '@/api/llm'
import {
  readSharedFile,
  writeSharedFile,
  writeBinarySharedFile,
  searchWebRaw
} from '@/api/ipc'
import { useProjectStore } from '@/stores/project'
import { useFactoryConfigStore } from '@/stores/factoryConfig'
import { buildChroniclerSystemMsg } from '@/prompts/agents/chronicler'
import {
  createDefaultStudioProjectProfile,
  formatStudioProjectProfile,
  formatStudioBibleForPrompt,
  normalizeStudioBible,
  type StudioBible,
  type StudioProjectProfile
} from '@/utils/novelStudioArchitecture'
import ChapterDiffModal from '@/components/ChapterDiffModal.vue'

defineOptions({ name: 'ChapterRenderer' })

const projectStore = useProjectStore()
const factoryConfigStore = useFactoryConfigStore()

const containerRef = ref<HTMLElement | null>(null)
const centerRef = ref<HTMLElement | null>(null)
const rightRef = ref<HTMLElement | null>(null)
const draftRef = ref<HTMLElement | null>(null)
const battleLogRef = ref<HTMLElement | null>(null)
const { sizes, onMouseDown } = useResizable([20, 42, 38], () => containerRef.value)
const { sizes: rightVSizes, onMouseDown: onRightVDown } = useResizableV([20, 35, 45], () => rightRef.value)

// ★ 通用亚面板拖动调节
function useSubPanelResize(containerRef: Ref<HTMLElement | null>) {
  const startDrag = (e: MouseEvent, prevEl: HTMLElement, nextEl: HTMLElement) => {
    e.preventDefault()
    const container = containerRef.value || prevEl.parentElement!
    const startY = e.clientY
    const prevH = prevEl.getBoundingClientRect().height
    const nextH = nextEl.getBoundingClientRect().height
    const totalH = prevH + nextH
    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientY - startY
      const newPrev = Math.max(60, Math.min(totalH - 60, prevH + delta))
      const pct1 = (newPrev / totalH * 100).toFixed(1)
      const pct2 = ((totalH - newPrev) / totalH * 100).toFixed(1)
      prevEl.style.flex = `0 0 ${pct1}%`
      nextEl.style.flex = `0 0 ${pct2}%`
    }
    const onUp = () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    document.body.style.cursor = 'ns-resize'
    document.body.style.userSelect = 'none'
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }
  return { startDrag }
}
const leftPanelRef = ref<HTMLElement | null>(null)
const centerPanelRef = ref<HTMLElement | null>(null)
const { startDrag: startSubDrag } = useSubPanelResize(containerRef)
const { invokeStream, content: planStreamContent, isStreaming: isPlanStreaming } = useAgentStream()

// ★ 调试输出面板
interface DebugOutput { raw: string; cleaned: string; jsonMatch: string | null }
const lastDebugOutput = ref<DebugOutput | null>(null)
const showFullDebug = ref(false)

// ===== 类型定义 =====
interface ForeshadowingItem {
  id: string
  content: string
  placedChapter: number
  plannedResolveChapter: number | null
  status: 'pending' | 'resolved'
  resolvedChapter: number | null
  resolvedContent: string | null
}

interface ParagraphOp {
  op: 'KEEP' | 'REVISE' | 'INSERT_AFTER' | 'DELETE'
  index: number           // 段落编号（1-based）
  content?: string        // REVISE/INSERT_AFTER 的新段落内容
  reason?: string         // 操作理由
}

interface EditorFeedback {
  verdict: 'pass' | 'revise' | null
  score: number          // ★ 0-100 质量分
  criticism: Array<{ point: string; suggestion: string; rewritten: string }>
  praise: string
  operations: ParagraphOp[]  // ★ 段落级操作列表
  suggestSplit: boolean   // ★ 明确建议拆分（非文本匹配）
}

interface AuditorFeedback {
  verdict: 'pass' | 'veto' | 'revise' | null
  score: number          // ★ 0-100，仅编辑分用于通过判定
  logicCheck: string
  oocCheck: string
  continuityCheck: string
  foreshadowingCheck: string
  aiFlattery: boolean    // ★ AI互夸检测
  severeFault: boolean   // ★ 严重过失（需重写）
  aiWritingSmell: boolean // ★ AI写作痕迹检测
  suggestSplit: boolean   // ★ 明确建议拆分（非文本匹配）
  reason: string
}

// ★ 审核通过阈值：编辑分≥75即通过（监制不打分，只做否决/重写判定）
const APPROVAL_SCORE_THRESHOLD = 90

// ★ 细纲格式
interface ChapterScene {
  location: string
  characters: string[]
  action: string               // 核心事件
  dialogue_hint: string        // 对话提示
  emotional_beat: string       // 情绪节拍
  foreshadow_plant: string     // 埋伏笔: fs_id: 内容
  foreshadow_resolve: string   // 收伏笔: fs_id: 回收方式
  cause: string                // ★ 因果链-因：这个场景为什么必须发生（承接前文什么）
  effect: string               // ★ 因果链-果：这个场景导致了什么变化（驱动后文什么）
}

// ★★★ 规范化上下文包 — 所有角色调用的统一信息源 ★★★
interface ChapterContext {
  // ── 全局信息 ──
  title: string                           // 作品标题
  premise: string                         // 核心创意
  fullOutline: string                     // 大纲全文（不截断）
  projectProfile: string                  // 创作中台画像

  // ── 卷级信息 ──
  actIndex: number                        // 当前卷索引
  actSummary: string                      // 当前卷摘要

  // ── 前文信息 ──
  prevChapterEnd: string                  // 前章结尾原文（500字）
  prevChapterSummary: string              // 前章摘要
  prevPendingScenes: string               // 前章遗留场景描述
  prevStateAfter: string                  // 前章state_after（因果链衔接）

  // ── 角色状态 ──
  characterStatesStr: string              // 格式化角色状态字符串
  characterStatesJson: Record<string, CharacterState>  // 完整角色状态对象

  // ── 伏笔系统 ──
  activeForeshadowings: string            // 格式化活跃伏笔字符串

  // ── 当前章细纲（审核/修订时使用）──
  chapterPlan?: ChapterPlan

  // ── 前文摘要（最近5章）──
  recentSummaries: string

  // ── 情节线进度 ──
  plotArcsStr: string
}

interface ChapterPlan {
  title: string
  scenes: ChapterScene[]
  pace: string                 // 快/中/慢
  hook: string                 // 章末钩子
  transition_in: string        // 与上章衔接方式
  target_words: number
  outline_progress?: number    // ★ 细纲师评估的大纲覆盖进度(0-1)
  // ★ 因果链字段（细纲师必须填写）
  state_before: string         // ★ 本章开始前的状态（角色关系/局势/信息）
  state_after: string          // ★ 本章结束后的状态（什么变了，不可逆改变）
  core_change: string          // ★ 本章核心变量变化："XX从A变为B"
  drives_next: string          // ★ 本章结局如何驱动下一章（为什么读者必须翻页）
  // 兼容旧字段
  events: string[]
  mood: string
  chars: string[]
  summary?: string             // ★ 章节摘要（fallback用）
  actIndex?: number            // ★ 所属卷索引（fallback用）
  foreshadow_hint?: string     // ★ 伏笔提示（fallback用）
}

interface Chapter {
  index: number
  title: string
  content: string
  summary: string
  status: 'pending' | 'approved' | 'under_review' | 'error' | 'draft' | 'needs_review'
  foreshadowing: ForeshadowingItem[]
  plan: ChapterPlan | null     // ★ 细纲
  pendingScenes?: Array<{location: string; characters: string[]; action: string; dialogue_hint: string; emotional_beat: string}>  // ★ 未完成的场景，传递给下一章
  splitCount?: number         // ★ 已拆分次数，防止重复拆分
  // ★ 版本对比：AI 每次重写前把当前 content 快照到 previousContent，
  // 用户可在章节列表点"对比"查看 diff，选择回滚或保留新版
  previousContent?: string
  previousSavedAt?: string
  previousReason?: string     // 保留是哪次操作触发的（rewrite/subdivide/edit/manual/...）
  // ★ 强制通过标记：`status === 'approved'` 不代表"审核合格"，可能是绕过审核的
  // 兜底态。健康度、Dashboard 要单独计数并提示用户处理。
  forcedApproval?: { at: string; reason: 'manual' | 'auditor-timeout' | 'accept-audit' | 'intervention' }
  reviewHistory: Array<{
    round: number
    editorVerdict: string
    editorScore: number
    editorCriticism: Array<any>
    editorPraise: string
    editorSuggestSplit: boolean
    auditorVerdict: string
    auditorAiFlattery: boolean
    auditorSevereFault: boolean
    auditorAiWritingSmell: boolean
    auditorSuggestSplit: boolean
    auditorReason: string
  }>
}

interface AdversarialEntry {
  id: string
  icon: string
  speaker: string
  chapterLabel: string
  round: number | null
  summary: string
  verdict?: string       // ★ 判定结果（pass/revise/veto）
  hasActions?: boolean   // ★ 是否显示操作按钮
}

// ★ 新增：状态追踪系统
interface CharacterState {
  name: string
  location: string
  mood: string
  knowledge: string[]
  status: string
}

interface PlotArc {
  name: string
  progress: string
  nextBeat: string
}

interface PublishingState {
  chapters: Chapter[]
  foreshadowings: ForeshadowingItem[]
  characterStates: Record<string, CharacterState>
  plotArcs: PlotArc[]
  chapterSummaries: string[]
  adversarialLog: AdversarialEntry[]
  outlineCoverage: number
  lastSavedAt: string
  allChapterPlans?: ChapterPlan[]  // ★ 全文细纲持久化
  skeletonResults?: ChapterSkeleton[]  // ★ 骨架持久化
  planAnalysisResult?: { targetChapters: number; targetWords: number; reason: string }  // ★ 分析结果持久化
  actChapterPlan?: { actIndex: number; actTitle: string; chapters: number; reason: string }[]  // ★ 每卷章节数
  actSummaries?: string[]  // ★ 卷级摘要（方案C）
  outlineDataSnapshot?: { title: string; premise: string; acts: any[]; rawContent: string }  // ★ 大纲快照（防止重启后丢失）
}

// ===== 鲁棒JSON解析（处理LLM输出的截断/格式问题） =====
function parseJsonRobust<T = any>(text: string): T | null {
  // ★ 同时支持 JSON 对象 {} 和 JSON 数组 []

  // 1. 先尝试直接解析全文
  try { return JSON.parse(text) } catch {}

  // 2. 提取第一个 { 或 [ 开始的 JSON
  const objMatch = text.match(/\{[\s\S]*/)
  const arrMatch = text.match(/\[[\s\S]*/)
  
  let json: string | null = null
  let isArray = false
  
  if (objMatch && arrMatch) {
    // 取更早出现的那个
    const objIdx = text.indexOf('{')
    const arrIdx = text.indexOf('[')
    if (objIdx < arrIdx) {
      json = objMatch[0]
      isArray = false
    } else {
      json = arrMatch[0]
      isArray = true
    }
  } else if (objMatch) {
    json = objMatch[0]
    isArray = false
  } else if (arrMatch) {
    json = arrMatch[0]
    isArray = true
  }
  
  if (!json) return null

  // 3. 尝试直接解析
  try { return JSON.parse(json) } catch {}

  // 4. 修复截断的 JSON：从后往前找最后一个完整闭合
  // ★ P1修复：跳过字符串引号内的闭合符，避免误截断
  //    「部分数据 > 完全丢失」，且后续代码有 null guard 保护
  const closeChar = isArray ? ']' : '}'
  
  for (let i = json.length - 1; i >= 0; i--) {
    if (json[i] === closeChar && !isInsideString(json, i)) {
      try { return JSON.parse(json.slice(0, i + 1)) } catch {}
    }
    if (json[i] === '}' && !isInsideString(json, i)) {
      // 对象内嵌套：在 } 后补外层闭合
      const candidate = json.slice(0, i + 1) + (isArray ? ']' : '}')
      try { return JSON.parse(candidate) } catch {}
    }
  }

  // 5. 最后手段：截到最后一个不在引号内的 } 并补闭合
  const lastBrace = findLastOutsideString(json, '}')
  if (lastBrace > 0) {
    const truncated = json.slice(0, lastBrace + 1) + (isArray ? ']' : '}')
    try { return JSON.parse(truncated) } catch {}
  }

  return null
}

// ★ P1修复辅助：判断 json[i] 是否在字符串引号内
function isInsideString(text: string, pos: number): boolean {
  let inString = false
  let escaped = false
  for (let i = 0; i < pos; i++) {
    const ch = text[i]
    if (escaped) { escaped = false; continue }
    if (ch === '\\') { escaped = true; continue }
    if (ch === '"') { inString = !inString }
  }
  return inString
}

// ★ P1修复辅助：找最后一个不在引号内的指定字符
function findLastOutsideString(text: string, ch: string): number {
  let inString = false
  let escaped = false
  let lastPos = -1
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (escaped) { escaped = false; continue }
    if (c === '\\') { escaped = true; continue }
    if (c === '"') { inString = !inString; continue }
    if (!inString && c === ch) { lastPos = i }
  }
  return lastPos
}

// ===== 状态 =====
const chapters = ref<Chapter[]>([])
const selectedChapter = ref<Chapter | null>(null)
const isChronicling = ref(false)
const isChroniclerStreaming = ref(false)
const rewriteStartChapter = ref(1)

// ★ 人工介入控制
const isPaused = ref(false)
const isStopped = ref(false)

// ★ 待审核章节干预状态
interface PendingIntervention {
  chapterIndex: number
  reason: string
  editorScore: number
  auditorScore: number
}
const pendingIntervention = ref<PendingIntervention | null>(null)

// ★ 撰写设置对话框
interface WritingSettings {
  targetWords: number
  writingStyle: string
  enableAiSmellDetection: boolean
  enableDialogueDriven: boolean
  generationScope: 'pilot' | 'next' | 'full'
  batchChapters: number
}
const showWritingSettings = ref(false)
const writingSettings = ref<WritingSettings>({
  targetWords: 3500,
  writingStyle: 'standard',
  enableAiSmellDetection: true,
  enableDialogueDriven: false,
  generationScope: 'pilot',
  batchChapters: 10
})
const studioProjectProfile = ref<StudioProjectProfile | null>(null)
const studioProfileStatus = ref('未发现创作中台画像，使用当前撰写设置')
const studioProfilePrompt = computed(() => studioProjectProfile.value ? formatStudioProjectProfile(studioProjectProfile.value) : '')

// ★ 设定圣经：跨工厂共享的核心设定，撰写章节前注入 chronicler
//   加载失败或没有条目时 bibleBlock 为空字符串，管线不受影响
const studioBible = ref<StudioBible | null>(null)
const studioBibleStatus = ref('未加载设定圣经')
const studioBiblePrompt = computed(() => studioBible.value ? formatStudioBibleForPrompt(studioBible.value) : '')

// ★ 修改后通过编辑器
const showEditModal = ref(false)
const editModalContent = ref('')
const editModalChapterIndex = ref(0)

// ★ 对抗日志意见操作
interface OpinionAction {
  entryId: string
  action: 'accept' | 'reject' | 'edit'
  content?: string
}
const opinionActions = ref<OpinionAction[]>([])

const foreshadowings = ref<ForeshadowingItem[]>([])
const currentEditorFeedback = ref<EditorFeedback | null>(null)
const currentAuditorFeedback = ref<AuditorFeedback | null>(null)
const adversarialLog = ref<AdversarialEntry[]>([])
const auditRound = ref(0)

// 大纲数据
const outlineData = ref<{ title?: string; premise?: string; acts?: Array<{title: string; summary: string; detail?: string}>; rawContent?: string }>({})
const outlineError = ref<string>('')
const outlineLoaded = ref(false)

// ★ 新增：细纲 + 覆盖度
const currentChapterPlan = ref<ChapterPlan | null>(null)
const allChapterPlans = ref<ChapterPlan[]>([])  // ★ 全文细纲（一次性生成）
const validChapterPlans = computed(() => allChapterPlans.value.filter(p => p != null))  // ★ 过滤null防黑屏
const showFullPlan = ref(false)  // ★ 全文细纲面板折叠状态
const outlineCoverage = ref(0)
// ★ 新增：细纲生成状态追踪
const planGenStatus = ref('')  // 当前 agent 工作状态描述
const planGenPhase = ref('')  // 分析/骨架/展开
const planAnalysisResult = ref<{ targetChapters: number; targetWords: number; reason: string } | null>(null)
const actChapterPlan = ref<{ actIndex: number; actTitle: string; chapters: number; reason: string }[]>([])
const actSummaries = ref<string[]>([])  // ★ 分析师：每卷章节数

// ★ 新增：Agent 输出可视化
interface AgentOutputEntry {
  time: string
  agent: string
  phase: string
  content: string
  charCount: number
  success: boolean
}
const agentOutputs = ref<AgentOutputEntry[]>([])
const showAgentOutputs = ref(false)
function logAgentOutput(agent: string, phase: string, content: string, success: boolean) {
  agentOutputs.value.push({
    time: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    agent, phase,
    content: content.slice(0, 2000),
    charCount: content.length,
    success
  })
  // 保留最近 50 条
  if (agentOutputs.value.length > 50) agentOutputs.value.shift()
}

// ★ 新增：状态追踪
const characterStates = ref<Record<string, CharacterState>>({})
const plotArcs = ref<PlotArc[]>([])
const chapterSummaries = ref<string[]>([])

// ===== 常量 =====
// ★ 不设审核轮次上限！先生明确要求自动化自愈，不要次数限制
// 审核循环一直运行直到双pass通过，每30轮发一次提醒日志

// ===== 计算属性 =====
const hasResumableChapters = computed(() => {
  // 有未完成章节 → 可续写
  if (chapters.value.some(c => c.status !== 'approved' || c.content.length === 0)) return true
  // 所有章节已通过但覆盖度不足 → 也可续写（追加新章节）
  if (outlineCoverage.value < 0.92 && chapters.value.length > 0) return true
  return false
})
const pendingChapters = computed(() => chapters.value.filter(c => c.status !== 'approved'))
const approvedChapters = computed(() => chapters.value.filter(c => c.status === 'approved'))

const chroniclerProgress = computed(() => {
  if (!isChronicling.value) return chapters.value.length > 0 ? `${approvedChapters.value.length}/${chapters.value.length}章通过` : '就绪'
  return `撰写中... ${approvedChapters.value.length}/${chapters.value.length}章通过`
})

const coveragePercent = computed(() => Math.round(outlineCoverage.value * 100))
const pendingForeshadowings = computed(() => foreshadowings.value.filter(f => f.status === 'pending'))
const resolvedForeshadowings = computed(() => foreshadowings.value.filter(f => f.status === 'resolved'))

const auditStatus = computed(() => {
  if (!selectedChapter.value || selectedChapter.value.status === 'approved') return ''
  if (auditRound.value > 0) return `审核第${auditRound.value}轮`
  return ''
})

// ===== 工具函数 =====
function formatNovelText(text: string): string {
  if (!text) return ''
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>')
    .replace(/^/, '<p>')
    .replace(/$/, '</p>')
}

// ★ 标题清洗：去掉"第N章"前缀，禁止重复标题
const USED_TITLES = new Set<string>()
function sanitizeTitle(title: string, chapterIndex: number): string {
  if (!title) return `第${chapterIndex + 1}章`
  // 去掉"第N章"前缀
  let clean = title.replace(/^第[一二三四五六七八九十百千零0-9]+章[：:\s]*/i, '')
  // 去掉"第N章"后缀
  clean = clean.replace(/[：:\s]*第[一二三四五六七八九十百千零0-9]+章$/i, '')
  // 如果标题为空，用默认
  if (!clean.trim()) return `第${chapterIndex + 1}章`
  // 检测重复：如果已用过，加序号
  if (USED_TITLES.has(clean)) {
    let suffix = 2
    while (USED_TITLES.has(`${clean}(${suffix})`)) suffix++
    clean = `${clean}(${suffix})`
  }
  USED_TITLES.add(clean)
  return clean
}

// ★ 从持久化恢复已用标题集
function loadUsedTitles() {
  USED_TITLES.clear()
  chapters.value.forEach(ch => {
    if (ch.title) USED_TITLES.add(ch.title)
  })
}

function formatterChapterAuditStatus(ch: Chapter): string {
  if (ch.status === 'approved') return '已通过'
  if (ch.status === 'under_review') return '审核中'
  if (ch.status === 'needs_review') return '需人工处理'
  return '待审'
}

function logAdversarial(icon: string, speaker: string, chapterLabel: string, round: number | null, summary: string) {
  adversarialLog.value.push({
    id: crypto.randomUUID(),
    icon,
    speaker,
    chapterLabel,
    round,
    summary: summary.length > 100 ? summary.slice(0, 100) + '…' : summary
  })
  // ★ 对抗日志超2000条自动截断，保留最新2000条
  if (adversarialLog.value.length > 2000) {
    adversarialLog.value = adversarialLog.value.slice(-2000)
  }
}

function scrollDraft() { nextTick(() => { if (draftRef.value) draftRef.value.scrollTop = draftRef.value.scrollHeight }) }
function scrollBattleLog() { nextTick(() => { if (battleLogRef.value) battleLogRef.value.scrollTop = battleLogRef.value.scrollHeight }) }

// ★ 版本对比：任何 AI/人工重写章节正文前先调用一次，快照当前内容
// 到 previousContent。已有正文（>20 字）才快照，避免把空白当"旧版本"。
function snapshotBefore(chapter: Chapter, reason: string) {
  if (!chapter.content || chapter.content.trim().length <= 20) return
  chapter.previousContent = chapter.content
  chapter.previousSavedAt = new Date().toISOString()
  chapter.previousReason = reason
}

// ★ 版本对比 modal 状态
const diffModalChapterIndex = ref<number | null>(null)
const diffChapter = computed(() => diffModalChapterIndex.value !== null ? chapters.value[diffModalChapterIndex.value] : null)

function openDiffModal(chapter: Chapter) {
  if (!chapter.previousContent) return
  diffModalChapterIndex.value = chapter.index
}

function closeDiffModal() { diffModalChapterIndex.value = null }

function rollbackChapter() {
  const ch = diffChapter.value
  if (!ch || !ch.previousContent) return
  // 回滚：把旧版换回来，同时把现在这个"新版"存进 previousContent 让用户
  // 后悔时还能再翻回来。改动来源标为 rollback。
  const currentContent = ch.content
  const currentTime = new Date().toISOString()
  ch.content = ch.previousContent
  ch.previousContent = currentContent
  ch.previousSavedAt = currentTime
  ch.previousReason = 'rollback'
  logAdversarial('↩️', '版本对比', `第${ch.index + 1}章`, null, '已回滚到旧版本（当前版本移入 previousContent，可再次对比）')
  saveState()
}

function keepNewVersion() {
  const ch = diffChapter.value
  if (!ch) return
  ch.previousContent = undefined
  ch.previousSavedAt = undefined
  ch.previousReason = undefined
  logAdversarial('✅', '版本对比', `第${ch.index + 1}章`, null, '已丢弃旧版本，保留当前版本')
  saveState()
}

// ★ 章节操作菜单：始终可用的重写/退回控件
const openActionMenu = ref<number | null>(null)

function toggleActionMenu(index: number) {
  openActionMenu.value = openActionMenu.value === index ? null : index
}

/** 从细纲重写：清空正文，重新跑审核循环让史官按当前细纲重新撰写 */
function rewriteFromPlan(ch: Chapter) {
  if (!confirm(`确定从细纲重写第${ch.index + 1}章？当前正文会被清空（旧版本会保留到 previousContent，可对比回滚）。`)) return
  snapshotBefore(ch, 'rewrite-from-plan')
  ch.content = ''
  ch.status = 'pending'
  ch.forcedApproval = undefined
  openActionMenu.value = null
  logAdversarial('🔄', '章节操作', `第${ch.index + 1}章`, null, '从细纲重写（清空正文，重跑审核）')
  saveState()
  // 触发一次审核循环，走完整生产管线
  auditLoop(ch.index)
}

/** 润色当前草稿：保留正文，让编辑按 revise 分支做段落级微调 */
function polishCurrentDraft(ch: Chapter) {
  if (!ch.content || ch.content.length < 100) {
    alert('当前草稿正文过短，无法润色。请先"从细纲重写"生成初稿。')
    return
  }
  if (!confirm(`确定润色第${ch.index + 1}章？将保留当前正文，走一遍审核+段落级修订。`)) return
  ch.status = 'pending'
  ch.forcedApproval = undefined
  openActionMenu.value = null
  logAdversarial('✍️', '章节操作', `第${ch.index + 1}章`, null, '润色当前草稿（保留正文，重跑审核）')
  saveState()
  auditLoop(ch.index)
}

/** 退回细纲：清空正文和细纲，交给细纲师重新规划这一章 */
function sendBackToPlanning(ch: Chapter) {
  if (!confirm(`确定把第${ch.index + 1}章退回细纲师？现有细纲和正文都会被清空，可对比旧正文。`)) return
  snapshotBefore(ch, 'send-back-to-planning')
  ch.content = ''
  ch.plan = null
  ch.status = 'pending'
  ch.forcedApproval = undefined
  openActionMenu.value = null
  logAdversarial('↩', '章节操作', `第${ch.index + 1}章`, null, '退回细纲师（需重新调用 planner 生成细纲后再撰写）')
  saveState()
}

function positiveInt(value: unknown, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : fallback
}

function applyStudioProfileToWritingSettings(profile: StudioProjectProfile) {
  writingSettings.value.targetWords = positiveInt(profile.targetWordsPerChapter, writingSettings.value.targetWords)
  writingSettings.value.batchChapters = positiveInt(profile.pilotChapters, writingSettings.value.batchChapters)
}

async function loadStudioProjectProfile() {
  try {
    const raw = await readSharedFile('studio_project_profile.json')
    if (raw && raw.trim() && raw.trim() !== '{}') {
      const loadedProfile: StudioProjectProfile = { ...createDefaultStudioProjectProfile(), ...JSON.parse(raw) }
      studioProjectProfile.value = loadedProfile
      applyStudioProfileToWritingSettings(loadedProfile)
      studioProfileStatus.value = `已加载：${loadedProfile.targetChapters}章 / 单章${loadedProfile.targetWordsPerChapter}字 / 试写${loadedProfile.pilotChapters}章`
      return
    }
  } catch {
    // 首次使用时没有画像文件是正常状态。
  }
  studioProjectProfile.value = null
  studioProfileStatus.value = '未发现创作中台画像，使用当前撰写设置'
}

async function loadStudioBible() {
  try {
    const raw = await readSharedFile('studio_bible.json')
    if (raw && raw.trim() && raw.trim() !== '{}') {
      studioBible.value = normalizeStudioBible(JSON.parse(raw))
      const promptText = formatStudioBibleForPrompt(studioBible.value)
      studioBibleStatus.value = promptText
        ? `已加载 ${promptText.length} 字设定圣经，撰写时会自动注入`
        : '设定圣经为空，未注入'
      return
    }
  } catch {
    // 未创建设定圣经是正常情况
  }
  studioBible.value = null
  studioBibleStatus.value = '未加载设定圣经'
}

/**
 * 给 planner / evaluator 类角色的 system prompt 追加 bible 上下文。
 * 无 bible 时原样返回，不产生多余空白。
 */
function withBibleSystem(base: string): string {
  const block = studioBiblePrompt.value
  if (!block) return base
  return `${base}\n\n【★ 设定圣经（严格遵守，不得推翻）】\n${block}`
}

function normalizeActChapterPlan(rawPlan: any[] | undefined, targetChapters: number) {
  const acts = outlineData.value.acts || []
  const expectedActs = Math.max(acts.length, rawPlan?.length || 0, 1)
  const minPerAct = targetChapters >= expectedActs * 2 ? 2 : 1
  const baseTotal = minPerAct * expectedActs
  const remaining = Math.max(0, targetChapters - baseTotal)
  const weights = Array.from({ length: expectedActs }, (_, i) => {
    const raw = Number(rawPlan?.[i]?.chapters)
    const summaryWeight = String(acts[i]?.summary || acts[i]?.detail || '').length
    return Number.isFinite(raw) && raw > 0 ? raw : Math.max(1, summaryWeight || 1)
  })
  const weightTotal = weights.reduce((sum, item) => sum + item, 0) || expectedActs
  const allocations = weights.map(weight => minPerAct + Math.floor(remaining * weight / weightTotal))
  let diff = targetChapters - allocations.reduce((sum, item) => sum + item, 0)
  let cursor = 0
  while (diff !== 0 && allocations.length > 0) {
    const idx = cursor % allocations.length
    if (diff > 0) {
      allocations[idx]++
      diff--
    } else if (allocations[idx] > minPerAct) {
      allocations[idx]--
      diff++
    }
    cursor++
    if (cursor > 10000) break
  }
  return allocations.map((chapters, index) => ({
    actIndex: index,
    actTitle: rawPlan?.[index]?.actTitle || acts[index]?.title || `第${index + 1}卷`,
    chapters,
    reason: rawPlan?.[index]?.reason || '按创作中台目标章数重新分配'
  }))
}

function resolveProductionStop(startIndex: number): number | null {
  if (writingSettings.value.generationScope === 'full') return null
  const batch = positiveInt(writingSettings.value.batchChapters, studioProjectProfile.value?.pilotChapters || 10)
  if (writingSettings.value.generationScope === 'pilot') return batch
  return startIndex + batch
}

function formatProductionGate(stopExclusive: number | null): string {
  if (stopExclusive == null) return '全书连续生产'
  return `本批到第 ${stopExclusive} 章后暂停`
}

// ★ 从大纲文本提取搜索关键词（用于细纲师联网搜索）
function extractSearchTopics(text: string): string[] {
  const topics: string[] = []
  // 提取中文专有名词（2-6字，排除常见词）
  const cnMatches = text.match(/[\u4e00-\u9fa5]{2,6}(?:国|城|岛|山|河|湖|海|教|派|门|帮|族|殿|宫|塔|术|法|阵|剑|刀|功)/g)
  if (cnMatches) topics.push(...cnMatches.slice(0, 3))
  // 提取英文专有名词
  const enMatches = text.match(/\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]+)*\b/g)
  if (enMatches) topics.push(...enMatches.filter(w => !['The','This','That','When','Where','What','How','Why'].includes(w)).slice(0, 2))
  // 提取书名号内容
  const bookMatches = text.match(/[《【](.+?)[》】]/g)
  if (bookMatches) topics.push(...bookMatches.map(m => m.slice(1, -1)).slice(0, 2))
  // 去重
  return [...new Set(topics)].slice(0, 5)
}

// ===== 构建上下文 =====
// ★ 新增：为史官构建完整上下文，不再依赖演绎日志
function buildWriterContext(chapterIndex: number): string {
  const parts: string[] = []
  if (studioProfilePrompt.value) {
    parts.push(studioProfilePrompt.value)
  }
  // ★ 设定圣经优先注入，让史官知道人物卡/世界规则/连续性约束
  if (studioBiblePrompt.value) {
    parts.push('【设定圣经（严格遵守）】\n' + studioBiblePrompt.value)
  }

  // 1. 角色状态
  const charEntries = Object.entries(characterStates.value)
  if (charEntries.length > 0) {
    parts.push('【角色当前状态】')
    charEntries.forEach(([name, state]) => {
      parts.push(`· ${name}: 位置=${state.location}, 心境=${state.mood}, 状态=${state.status}`)
      if (state.knowledge.length > 0) {
        parts.push(`  已知: ${state.knowledge.join('; ')}`)
      }
    })
  }

  // 2. 情节线进度
  if (plotArcs.value.length > 0) {
    parts.push('【情节线进度】')
    plotArcs.value.forEach(arc => {
      parts.push(`· ${arc.name}: ${arc.progress} → 下一节拍: ${arc.nextBeat}`)
    })
  }

  // 3. 前文摘要（最近5章）
  const recentSummaries = chapterSummaries.value.slice(-5)
  if (recentSummaries.length > 0) {
    parts.push('【前文摘要】')
    const startIdx = Math.max(0, chapterSummaries.value.length - 5)
    recentSummaries.forEach((s, i) => {
      parts.push(`第${startIdx + i + 1}章: ${s}`)
    })
  }

  // 4. ★ 上一章结尾原文 + 未完成场景
  if (chapterIndex > 0) {
    const prevChapter = chapters.value[chapterIndex - 1]
    if (prevChapter && prevChapter.content && prevChapter.content.length > 0) {
      const ending = prevChapter.content.slice(-500)
      parts.push(`\n【上一章结尾原文（必须承接）】`)
      parts.push(ending)
    }
    // ★ 传递上一章未完成的场景
    if (prevChapter?.pendingScenes && prevChapter.pendingScenes.length > 0) {
      // 检测哪些场景是"二次遗留"（上上章就已经遗留过了）
      const prevPrevPending = chapterIndex > 1 ? (chapters.value[chapterIndex - 2]?.pendingScenes || []) : []
      const prevIds = new Set(prevPrevPending.map(s => s.action?.slice(0, 20)))
      const recurring = prevChapter.pendingScenes.filter(s => prevIds.has(s.action?.slice(0, 20)))

      parts.push(`\n【上一章遗留场景（必须优先完成）】`)
      if (recurring.length > 0) {
        parts.push('以下场景已遗留超过一章，必须在本章压缩收尾（每个场景不超过500字，快速推进，不得展开描写）：')
      } else {
        parts.push('以下场景在上一章中未被覆盖，本章必须先完成这些场景，再开始本章自己的细纲：')
      }
      prevChapter.pendingScenes.forEach((s, i) => {
        const isRecurring = recurring.some(r => r.action?.slice(0, 20) === s.action?.slice(0, 20))
        const tag = isRecurring ? '【压缩收尾】' : ''
        parts.push(`遗留${i + 1}. ${tag}地点:${s.location} | 角色:${s.characters.join(',')} | 事件:${s.action} | 情绪:${s.emotional_beat}`)
      })
    }
  }

  // 4. 未回收伏笔（移除了上一章原文注入，由衔接铁律prompt自行处理衔接）
  // ★ 上一章原文不再注入：衔接铁律已在prompt中要求直接续写，原文会强化复述冲动

  // 5. 未回收伏笔
  const pendingFs = foreshadowings.value.filter(f => f.status === 'pending')
  if (pendingFs.length > 0) {
    parts.push('【未回收伏笔】')
    pendingFs.forEach(f => {
      parts.push(`· ${f.id}: ${f.content} (计划收于第${(f.plannedResolveChapter || 0) + 1}章)`)
    })
  }

  return parts.join('\n')
}


// ★★★ 规范化上下文构建 — 所有角色的统一信息入口 ★★★
function buildChapterContext(chapterIndex: number): ChapterContext {
  const outActs = buildFullOutline()
  const actIdx = (() => {
    let cumCh = 0
    for (let a = 0; a < actChapterPlan.value.length; a++) {
      cumCh += actChapterPlan.value[a].chapters
      if (chapterIndex < cumCh) return a
    }
    return 0
  })()
  const actSummaryText = actSummaries.value[actIdx] || ''

  // 前章信息
  let prevChapterEnd = ''
  let prevChapterSummary = ''
  let prevPendingScenes = ''
  let prevStateAfter = ''
  if (chapterIndex > 0) {
    const prev = chapters.value[chapterIndex - 1]
    if (prev) {
      prevChapterEnd = prev.content ? prev.content.slice(-500) : ''
      prevChapterSummary = chapterSummaries.value[chapterIndex - 1] || ''
      prevStateAfter = prev.plan?.state_after || ''
      if (prev.pendingScenes && prev.pendingScenes.length > 0) {
        prevPendingScenes = prev.pendingScenes.map((s: any, i: number) =>
          `遗留${i + 1}. 地点:${s.location} | 角色:${s.characters.join(',')} | 事件:${s.action} | 情绪:${s.emotional_beat}`
        ).join('\n')
      }
    }
  }

  // 角色状态
  const charEntries = Object.entries(characterStates.value)
  const characterStatesStr = charEntries.length > 0
    ? charEntries.map(([n, s]) => `${n}: 位置=${s.location}, 心境=${s.mood}, 状态=${s.status}${s.knowledge.length > 0 ? ', 已知=' + s.knowledge.join('; ') : ''}`).join('\n')
    : '无'

  // 伏笔
  const pendingFs = foreshadowings.value.filter(f => f.status === 'pending')
  const activeForeshadowings = pendingFs.length > 0
    ? pendingFs.map(f => `· ${f.id}: ${f.content} (计划收于第${(f.plannedResolveChapter || 0) + 1}章)`).join('\n')
    : '无'

  // 前文摘要
  const recentSums = chapterSummaries.value.slice(-5)
  const recentSummaries = recentSums.length > 0
    ? (() => {
        const startIdx = Math.max(0, chapterSummaries.value.length - 5)
        return recentSums.map((s, i) => `第${startIdx + i + 1}章: ${s}`).join('\n')
      })()
    : ''

  // 情节线
  const plotArcsStr = plotArcs.value.length > 0
    ? plotArcs.value.map(a => `· ${a.name}: ${a.progress} → 下一节拍: ${a.nextBeat}`).join('\n')
    : ''

  return {
    title: outlineData.value.title || '未命名',
    premise: outlineData.value.premise || '',
    fullOutline: outActs,
    projectProfile: studioProfilePrompt.value,
    actIndex: actIdx,
    actSummary: actSummaryText,
    prevChapterEnd,
    prevChapterSummary,
    prevPendingScenes,
    prevStateAfter,
    characterStatesStr,
    characterStatesJson: characterStates.value,
    activeForeshadowings,
    chapterPlan: chapters.value[chapterIndex]?.plan || undefined,
    recentSummaries,
    plotArcsStr,
  }
}

// ===== 数据加载 =====
async function loadOutlineData() {
  outlineError.value = ''
  // ★ 优先从 projectStore.outline 读取（绕过演绎工厂，剧本工厂应用后直接可用）
  const storeOutline = projectStore.outline
  if (storeOutline && storeOutline.acts && storeOutline.acts.length > 0) {
    const rawActs = storeOutline.acts
    rawActs.forEach((a: any, i: number) => {
      if (a.title && (a.title.length > 40 || a.title.includes('】') || a.title.includes('**'))) {
        const firstLine = (a.detail || '').split('\n').find((l: string) => l.trim().length > 0 && l.trim().length <= 40) || ''
        a.title = firstLine.replace(/^#+\s*/, '').replace(/（\d+-\d+集）/, '').trim() || `第${i + 1}卷`
      }
    })
    outlineData.value = {
      title: storeOutline.title || '',
      premise: storeOutline.premise || '',
      acts: rawActs as any,
      rawContent: (storeOutline as any).architectRawContent || ''
    }
    outlineLoaded.value = true
    return
  }

  // fallback：读取演绎工厂写入的共享文件
  try {
    const content = await readSharedFile('outline_for_production.json')
    const data = JSON.parse(content)
    if (!data.acts || data.acts.length === 0) {
      outlineError.value = '大纲缺少卷次数据，请先在剧本工厂生成大纲'
      outlineLoaded.value = false
      return
    }
    // ★ 修复损坏的卷标题（title混入了正文内容）
    if (data.acts) {
      data.acts.forEach((a: any, i: number) => {
        if (a.title && (a.title.length > 40 || a.title.includes('】') || a.title.includes('**'))) {
          // title 超长或包含 markdown 标记 → 从 detail 第一行提取
          const firstLine = (a.detail || '').split('\n').find((l: string) => l.trim().length > 0 && l.trim().length <= 40) || ''
          a.title = firstLine.replace(/^#+\s*/, '').replace(/（\d+-\d+集）/, '').trim() || `第${i + 1}卷`
        }
      })
    }
    outlineData.value = { title: data.title, premise: data.premise, acts: data.acts, rawContent: data.architectRawContent || '' }
    outlineLoaded.value = true
    outlineError.value = ''
  } catch (e) {
    outlineError.value = '大纲加载失败：' + ((e as Error).message || String(e))
    outlineLoaded.value = false
  }
}

// ===== 章节管理 =====
function selectChapter(ch: Chapter) {
  selectedChapter.value = ch
  currentChapterPlan.value = ch.plan || null
  if (ch.reviewHistory && ch.reviewHistory.length > 0) {
    const last = ch.reviewHistory[ch.reviewHistory.length - 1]
    currentEditorFeedback.value = {
      verdict: (last.editorVerdict as 'pass' | 'revise') || null,
      score: 0,
      criticism: last.editorCriticism || [],
      praise: last.editorPraise || '',
      operations: [],
      suggestSplit: last.editorSuggestSplit || false
    }
    currentAuditorFeedback.value = {
      verdict: (last.auditorVerdict as 'pass' | 'veto' | 'revise') || null,
      score: 0,
      logicCheck: '',
      oocCheck: '',
      continuityCheck: '',
      foreshadowingCheck: '',
      aiFlattery: last.auditorAiFlattery || false,
      severeFault: last.auditorSevereFault || false,
      aiWritingSmell: last.auditorAiWritingSmell || false,
      suggestSplit: last.auditorSuggestSplit || false,
      reason: last.auditorReason || ''
    }
  } else {
    currentEditorFeedback.value = null
    currentAuditorFeedback.value = null
  }
  auditRound.value = ch.reviewHistory ? ch.reviewHistory.length : 0
}

// ===== ★ 章节细纲生成 =====
// ===== ★ 全文细纲一次性生成 =====
// ===== ★ 章纲骨架（轻量，仅标题+摘要+节奏） =====
interface ChapterSkeleton {
  title: string
  summary: string
  actIndex: number
  event_summary: string  // 本章所属事件简述
  pace: string
  hook: string
  transition_in: string
  foreshadow_hint: string  // 伏笔规划提示
}

// ===== ★ 大纲全文构建（优先使用完整大纲，不再截断到200字summary）=====
function buildFullOutline(): string {
  // 优先使用 rawContent（architectRawContent 全文），其次用每卷 detail 拼接，最后 fallback 到 summary
  const raw = outlineData.value.rawContent
  if (raw && raw.length > 200) return raw
  // fallback: 用 detail 字段拼接
  const acts = outlineData.value.acts || []
  if (acts.some(a => (a as any).detail && (a as any).detail.length > 200)) {
    return acts.map((a, i) => `第${i+1}卷：${a.title}\n${(a as any).detail || a.summary}`).join('\n')
  }
  // 最终 fallback
  return acts.map((a, i) => `第${i+1}卷：${a.title}\n${a.summary}`).join('\n')
}

// ===== ★ 故事规模分析（LLM 分析大纲复杂度决定字数/章数）=====
async function analyzeStoryScale(_retryCount: number = 0): Promise<{ targetChapters: number; targetWords: number; reason: string }> {
  planGenStatus.value = '🔍 分析师正在评估故事规模...'
  planGenPhase.value = '分析'
  logAdversarial('🔍', '分析师', '规模', null, '分析大纲复杂度，决定目标字数和章节数...')

  const outActs = buildFullOutline()
  const charList = (outlineData.value as any).characters?.map((c: any) => `${c.name}: ${c.description || ''}`).join('\n') || ''
  const profileBlock = studioProfilePrompt.value ? `\n${studioProfilePrompt.value}\n` : ''

  const prompt = `你是网文规模评估师。根据剧本大纲的题材、复杂度和内容量，估算这部作品的总字数和章节数。
${profileBlock}

【作品】${outlineData.value.title || '未命名'}
【核心创意】${outlineData.value.premise || ''}
【大纲卷数】${outlineData.value.acts?.length || '?'}卷
【剧本大纲】
${outActs}
【角色列表】
${charList}

═══════════════════════════════════════
【同类网文代表作参考】
═══════════════════════════════════════

| 题材 | 代表作 | 字数 | 章节 | 均章字数 |
|------|--------|------|------|----------|
| 玄幻仙侠 | 斗破苍穹 | 530万 | 1648章 | 3200字 |
| 玄幻仙侠 | 遮天 | 550万 | 1880章 | 2900字 |
| 玄幻仙侠 | 凡人修仙传 | 740万 | 2446章 | 3000字 |
| 玄幻仙侠 | 一念永恒 | 410万 | 1314章 | 3100字 |
| 都市现实 | 全职高手 | 520万 | 1728章 | 3000字 |
| 都市现实 | 赘婿 | 450万 | 1146章 | 3900字 |
| 科幻末日 | 深空彼岸 | 340万 | 1218章 | 2800字 |
| 科幻末日 | 夜的命名术 | 320万 | 1164章 | 2700字 |
| 历史架空 | 庆余年 | 370万 | 1432章 | 2600字 |
| 历史架空 | 雪中悍刀行 | 450万 | 1150章 | 3900字 |
| 悬疑灵异 | 鬼吹灯 | 130万 | 460章 | 2800字 |
| 悬疑灵异 | 盗墓笔记 | 180万 | 632章 | 2800字 |
| 游戏系统 | 超神机械师 | 430万 | 1460章 | 2900字 |
| 女频言情 | 知否 | 160万 | 582章 | 2700字 |

参考范围：轻量级50-150万字 / 中等150-350万字 / 重量级350-600万字 / 史诗级600万字以上

═══════════════════════════════════════
【评估步骤】
═══════════════════════════════════════

1. 判断题材：这部剧本大纲属于什么题材？（可混合，如"玄幻+权谋"）
2. 找参考：上面哪些代表作跟它最像？规模差距多大？
3. 分析复杂度：
   - 主线事件数量（粗略统计）
   - 支线数量（有几条独立的故事线）
   - 角色规模（有名有姓的角色大约多少人）
   - 世界观规模（需要描写多少个不同的地方/势力/体系）
4. 对比参考作品：
   - 比参考作品简单还是复杂？
   - 支线比参考作品多还是少？
   - 规模是参考作品的百分之几？
5. 得出估算：总字数、总章节数（总字数÷2500）

【创作中台硬约束】
- 如果提供了项目画像，targetChapters 必须等于画像中的目标总章数。
- wordsPerChapter 必须优先使用画像中的单章字数。
- targetWords = targetChapters × wordsPerChapter。
- actChapterPlan 需要把目标总章数分配到每一卷，不能自行扩成百万长篇。
- 用户可以先试写一批章节；规模评估只负责全书目标，不要求一次性写完整本。

═══════════════════════════════════════
【输出格式】严格JSON，不要markdown代码块：
{
  "genre": "判断的题材",
  "similarWorks": ["最像的2-3部代表作"],
  "complexity": "简单/中等/复杂/极其复杂",
  "mainlineEvents": 25,
  "subplotCount": 6,
  "characterCount": 15,
  "targetWords": 800000,
  "targetChapters": 320,
  "wordsPerChapter": 2500,
  "reason": "一句话总结判断依据",
  "actChapterPlan": [
    { "actIndex": 0, "actTitle": "卷标题", "chapters": 本卷章节数, "reason": "分配理由" }
  ]
}

⚠️ 校验：
1. actChapterPlan中所有chapters之和必须等于targetChapters
2. 每卷最少2章
3. ★★★ actChapterPlan的卷数必须与大纲的卷数完全一致！大纲有几卷就输出几个actChapterPlan条目，不得合并或省略任何一卷。如果你只看到部分卷次，仍然必须为每一卷输出对应的条目。
4. targetWords由创作中台画像或用户选择篇幅决定，不要因为参考作品很长就擅自放大目标。

【用户可选篇幅】
- 短篇：20万字（80章×2500字）
- 中篇：30万字（120章×2500字）
- 长篇：50万字（200章×2500字）
- 超长篇：80万字（320章×2500字）`

  // ★ 直接监听 Tauri 事件，不走 invokeStream
  let rawContent = ''
  const unlisteners: UnlistenFn[] = []
  try {
    const taskId = await invokeAgentStream('Architect', {
      system: withBibleSystem('你是网文规模评估师。严格以JSON格式输出。'),
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3,
      maxTokens: 16384,
    })

    await new Promise<void>((resolve, reject) => {
      let done = false
      const timer = setTimeout(() => { if (!done) { done = true; reject(new Error('分析超时(10分钟)')) } }, 600000)
      listen<{ taskId: string; fullContent: string }>('llm-chunk', (e) => {
        if (e.payload.taskId !== taskId || done) return
        rawContent = e.payload.fullContent
      }).then(u => unlisteners.push(u))
      listen<{ taskId: string; content: string; partial?: boolean; error?: string; usage?: any }>('llm-done', (e) => {
        if (e.payload.taskId !== taskId || done) return
        done = true; clearTimeout(timer)
        if (e.payload.content) rawContent = e.payload.content
        if (e.payload.usage) projectStore.addApiUsage(e.payload.usage)
        if (e.payload.partial) reject(new Error(e.payload.error || 'partial'))
        else resolve()
      }).then(u => unlisteners.push(u))
      listen<{ taskId: string; error: string }>('llm-error', (e) => {
        if (e.payload.taskId !== taskId || done) return
        done = true; clearTimeout(timer)
        reject(new Error(e.payload.error))
      }).then(u => unlisteners.push(u))
    })

    const cleaned = filterThinkingContent(rawContent)
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      // ★ 修复 MiniMax 可能输出中文数字（如"约25"→"25"）
      const fixedJson = jsonMatch[0].replace(/:(\s*)约?(\d+)/g, ':$1$2').replace(/:(\s*)大约(\d+)/g, ':$1$2')
      const analysis = JSON.parse(fixedJson)
      let targetChapters = analysis.targetChapters || 50
      let targetWords = analysis.targetWords || (targetChapters * 2500)
      const profileTargetChapters = positiveInt(studioProjectProfile.value?.targetChapters, 0)
      const wordsPerChapter = positiveInt(studioProjectProfile.value?.targetWordsPerChapter || analysis.wordsPerChapter, writingSettings.value.targetWords || 2500)
      if (profileTargetChapters > 0) {
        targetChapters = profileTargetChapters
        targetWords = targetChapters * wordsPerChapter
        writingSettings.value.targetWords = wordsPerChapter
        logAdversarial('🎛️', '创作中台', '规模', null, `使用画像硬约束：${targetChapters}章 × ${wordsPerChapter}字`)
      }
      const normalizedActPlan = normalizeActChapterPlan(analysis.actChapterPlan, targetChapters)
      actChapterPlan.value = normalizedActPlan
      // ★ 校验：卷数必须与大纲一致
      const expectedActs = outlineData.value.acts?.length || 0
      if (Array.isArray(analysis.actChapterPlan) && analysis.actChapterPlan.length > 0) {
        if (expectedActs > 0 && analysis.actChapterPlan.length !== expectedActs) {
          logAdversarial('⚠️', '分析师', '规模', null, `卷数不匹配：大纲有${expectedActs}卷，分析师输出${analysis.actChapterPlan.length}卷，已按大纲卷数配平`)
        }
        logAdversarial('✅', '分析师', '规模', null, `分析完成：${(targetWords / 10000).toFixed(1)}万字 / ${targetChapters}章（${normalizedActPlan.length}卷）`)
        normalizedActPlan.forEach((a: any) => {
          logAdversarial('📋', '分析师', `第${a.actIndex + 1}卷`, null, `${a.actTitle}: ${a.chapters}章 — ${a.reason}`)
        })
      } else {
        logAdversarial('✅', '分析师', '规模', null, `分析完成：${(targetWords / 10000).toFixed(1)}万字 / ${targetChapters}章 — ${analysis.reason?.slice(0, 80)}`)
        normalizedActPlan.forEach((a: any) => {
          logAdversarial('📋', '分析师', `第${a.actIndex + 1}卷`, null, `${a.actTitle}: ${a.chapters}章 — ${a.reason}`)
        })
      }
      // ★ 尊重用户选择的目标字数，不再强制上调
      if (targetWords < 200000) {
        logAdversarial('⚠️', '分析师', '规模', null, `目标字数${(targetWords / 10000).toFixed(1)}万字过低，提醒：短篇可能影响故事完整性`)
      }
      planGenStatus.value = `📊 分析结果：${(targetWords / 10000).toFixed(1)}万字 / ${targetChapters}章`
      planAnalysisResult.value = { targetChapters, targetWords, reason: `${analysis.reason || ''}${profileTargetChapters > 0 ? '；已应用创作中台目标章数。' : ''}` }
      await saveState()  // ★ 持久化分析师结果
      logAgentOutput('Architect', '分析师', rawContent, true)
      return { targetChapters, targetWords, reason: planAnalysisResult.value.reason }
    }
  } catch (e: any) {
    logAdversarial('⚠️', '分析师', '规模', null, `分析失败: ${e.message}，重试...`)
    logAgentOutput('Architect', '分析师', rawContent || '(无输出)', false)
    // ★ 卷数不匹配时重试（最多2次）
    if (e.message.includes('卷数不匹配') && !_retryCount) {
      return analyzeStoryScale(_retryCount + 1)
    }
  } finally {
    unlisteners.forEach(u => u())
  }

  // fallback
  const outLen = outActs.length + (outlineData.value.premise?.length || 0)
  const profileFallback = positiveInt(studioProjectProfile.value?.targetChapters, 0)
  const fallback = profileFallback || Math.max(20, Math.min(80, Math.round(outLen * 8 / 2500)))
  const wordsPerChapter = positiveInt(studioProjectProfile.value?.targetWordsPerChapter, writingSettings.value.targetWords || 2500)
  logAdversarial('⚠️', '分析师', '规模', null, `使用默认估算：${fallback}章`)
  actChapterPlan.value = normalizeActChapterPlan(undefined, fallback)
  planAnalysisResult.value = { targetChapters: fallback, targetWords: fallback * wordsPerChapter, reason: profileFallback ? '使用创作中台画像兜底' : '默认估算' }
  return { targetChapters: fallback, targetWords: fallback * wordsPerChapter, reason: planAnalysisResult.value.reason }
}

// ===== ★ 按卷分批展开细纲 =====
// ★ 展开进度追踪（UI 可视化）
interface ActExpandStatus {
  actIndex: number
  actTitle: string
  totalSkeletons: number
  expandedPlans: number
  status: 'pending' | 'expanding' | 'done' | 'failed'
  error?: string
}
const expandProgress = ref<ActExpandStatus[]>([])

// ★ 骨架结果 ref（UI可见）
const skeletonResults = ref<ChapterSkeleton[]>([])

async function generateChapterSkeletons(targetChapters?: number): Promise<ChapterSkeleton[]> {
  planGenStatus.value = '🦴 细纲师正在生成章节骨架...'
  planGenPhase.value = '骨架'
  logAdversarial('📋', '细纲师', '骨架', null, '生成章纲骨架...')

  const outActs = buildFullOutline()
  const chapters = targetChapters || planAnalysisResult.value?.targetChapters || 100

  const prompt = `你是网文细纲师。根据大纲，生成章纲骨架。

【作品】${outlineData.value.title || '未命名'}
【核心创意】${outlineData.value.premise || ''}
【剧本大纲】
${outActs}

【任务】
1. 本书目标生成 ${chapters} 章，每章约2000-3000中文字
2. 按照大纲每卷的剧情密度分配章节数，冲突密集的卷多分章，过渡性的卷少分章
3. **严格要求**：输出的JSON数组长度必须在 ${Math.floor(chapters * 0.9)} 到 ${Math.ceil(chapters * 1.1)} 之间（即${chapters}章±10%）。如果不够，继续生成直到达标。绝对不能少于 ${Math.floor(chapters * 0.9)} 章！
4. 每章需包含：标题、一句话摘要、所属卷索引(actIndex)、节奏、钩子、事件摘要
5. 章标题要有网文感，能吸引读者点击

【输出格式】严格JSON数组，不要带markdown代码块：
[
  {
    "title": "章节标题",
    "summary": "一句话剧情摘要",
    "actIndex": 0,
    "event_summary": "本章所属事件的简述",
    "pace": "快/中/慢",
    "hook": "章末钩子",
    "transition_in": "衔接方式",
    "foreshadow_hint": "伏笔提示"
  }
]

**再次强调**：JSON数组长度必须 >= ${Math.floor(chapters * 0.9)} 个元素。输出完成后自查数量。`

  let attempt = 0
  const MAX_ATTEMPTS = 10
  while (attempt < MAX_ATTEMPTS) {
    attempt++
    planGenStatus.value = `🦴 细纲师正在生成骨架（第${attempt}次尝试）...`

    // ★ 直接监听 Tauri 事件，不走 invokeStream
    let rawContent = ''
    const unlisteners: UnlistenFn[] = []
    try {
      const taskId = await invokeAgentStream('Chronicler', {
        system: withBibleSystem('你是网文细纲师。输出严格JSON数组。'),
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.6,
        maxTokens: 393216,
        thinking: { type: 'disabled' },  // 细纲师不需要thinking，走Flash非思考模式
      })

      await new Promise<void>((resolve, reject) => {
        let done = false
        const timer = setTimeout(() => { if (!done) { done = true; reject(new Error('骨架生成超时(10分钟)')) } }, 600000)
        listen<{ taskId: string; fullContent: string }>('llm-chunk', (e) => {
          if (e.payload.taskId !== taskId || done) return
          rawContent = e.payload.fullContent
          planStreamContent.value = rawContent
        }).then(u => unlisteners.push(u))
        listen<{ taskId: string; content: string; partial?: boolean; error?: string; usage?: any }>('llm-done', (e) => {
          if (e.payload.taskId !== taskId || done) return
          done = true; clearTimeout(timer)
          if (e.payload.content) rawContent = e.payload.content
          if (e.payload.usage) projectStore.addApiUsage(e.payload.usage)
          planStreamContent.value = rawContent
          if (e.payload.partial) reject(new Error(e.payload.error || 'partial'))
          else resolve()
        }).then(u => unlisteners.push(u))
        listen<{ taskId: string; error: string }>('llm-error', (e) => {
          if (e.payload.taskId !== taskId || done) return
          done = true; clearTimeout(timer)
          reject(new Error(e.payload.error))
        }).then(u => unlisteners.push(u))
      })

      const cleaned = filterThinkingContent(rawContent)
      const jsonMatch = cleaned.match(/\[[\s\S]*\]/)
      lastDebugOutput.value = { raw: rawContent, cleaned, jsonMatch: jsonMatch ? jsonMatch[0] : null }
      if (jsonMatch) {
        const rawArr = JSON.parse(jsonMatch[0])
        const minRequired = Math.floor(chapters * 0.9)
        if (Array.isArray(rawArr) && rawArr.length >= minRequired) {
          skeletonResults.value = rawArr as ChapterSkeleton[]
          planGenStatus.value = `🦴 骨架生成完成！共${rawArr.length}章（目标${chapters}章）`
          logAdversarial('✅', '细纲师', '骨架', null, `骨架生成完成！共${rawArr.length}章（目标${chapters}章）`)
          logAgentOutput('Chronicler', '骨架', rawContent, true)
          return rawArr as ChapterSkeleton[]
        } else if (Array.isArray(rawArr) && rawArr.length > 0) {
          // ★ 数量不足时保留已有骨架，让细纲师在已有基础上细分扩展
          const existingCount = rawArr.length
          const remaining = minRequired - existingCount
          logAdversarial('🔄', '细纲师', '骨架', null, `骨架数量不足：${existingCount}/${chapters}章（需>=${minRequired}）。保留已有${existingCount}章，要求再细分${remaining}章...`)
          skeletonResults.value = rawArr as ChapterSkeleton[]
          // ★ 构建细分扩展prompt：把已有骨架作为输入，要求细分
          const existingSkeletonDesc = rawArr.map((sk: any, idx: number) =>
            `第${idx + 1}章「${sk.title}」（第${(sk.actIndex ?? 0) + 1}卷）：${sk.summary}【${sk.pace}】`
          ).join('\n')
          const subdividePrompt = `你是网文细纲师。已有一份章节骨架（${existingCount}章），但数量不足（目标${chapters}章，还差${remaining}章）。

请从现有骨架中挑选**剧情最丰富、冲突最密集**的章节，将它们进一步细分。每个被选中的章节可以拆成2-3个更细的章节。

【已有骨架】
${existingSkeletonDesc}

【任务】
1. 挑选需要细分的章节（优先选：摘要中包含多个事件的、节奏为"快"的、属于冲突密集卷次的）
2. 将选中章节拆成2-3个更细粒度的章节
3. 输出**完整的全部章节列表**（保留原有+新增的），保持顺序
4. JSON数组长度必须 >= ${minRequired}

【输出格式】严格JSON数组（全部章节，含原有+新增）：
[\n  { "title": "...", "summary": "...", "actIndex": 0, "event_summary": "...", "pace": "快/中/慢", "hook": "...", "transition_in": "...", "foreshadow_hint": "..." }\n]`
          try {
            const subdivideTaskId = await invokeAgentStream('Chronicler', {
              system: withBibleSystem('你是网文细纲师。输出严格JSON数组。'),
              messages: [{ role: 'user', content: subdividePrompt }],
              temperature: 0.6,
              maxTokens: 393216,
              thinking: { type: 'disabled' },  // 细纲师不需要thinking，走Flash非思考模式
            })
            let subdivideContent = ''
            const subUnlisteners: UnlistenFn[] = []
            await new Promise<void>((resolve, reject) => {
              let done = false
              const timer = setTimeout(() => { if (!done) { done = true; reject(new Error('细分超时(10分钟)')) } }, 600000)
              listen<{ taskId: string; fullContent: string }>('llm-chunk', (e) => {
                if (e.payload.taskId !== subdivideTaskId || done) return
                subdivideContent = e.payload.fullContent
                planStreamContent.value = subdivideContent
              }).then(u => subUnlisteners.push(u))
              listen<{ taskId: string; content: string; partial?: boolean; error?: string }>('llm-done', (e) => {
                if (e.payload.taskId !== subdivideTaskId || done) return
                done = true; clearTimeout(timer)
                if (e.payload.content) subdivideContent = e.payload.content
                resolve()
              }).then(u => subUnlisteners.push(u))
              listen<{ taskId: string; error: string }>('llm-error', (e) => {
                if (e.payload.taskId !== subdivideTaskId || done) return
                done = true; clearTimeout(timer)
                reject(new Error(e.payload.error))
              }).then(u => subUnlisteners.push(u))
            })
            subUnlisteners.forEach(u => u())
            const subCleaned = filterThinkingContent(subdivideContent)
            const subJsonMatch = subCleaned.match(/\[[\s\S]*\]/)
            if (subJsonMatch) {
              const subArr = JSON.parse(subJsonMatch[0])
              if (Array.isArray(subArr) && subArr.length >= minRequired) {
                skeletonResults.value = subArr as ChapterSkeleton[]
                planGenStatus.value = `🦴 骨架细分完成！共${subArr.length}章（目标${chapters}章）`
                logAdversarial('✅', '细纲师', '骨架', null, `骨架细分完成！${existingCount}章→${subArr.length}章（目标${chapters}章）`)
                logAgentOutput('Chronicler', '骨架细分', subdivideContent, true)
                return subArr as ChapterSkeleton[]
              } else {
                logAdversarial('🔄', '细纲师', '骨架', null, `细分后仍不足：${subArr?.length ?? 0}/${chapters}章`)
              }
            }
          } catch (subErr: any) {
            logAdversarial('🔄', '细纲师', '骨架', null, `细分扩展失败: ${subErr.message}`)
          }
          logAdversarial('🔄', '细纲师', '骨架', null, `细分扩展未达标，继续完整重生成...`)
        } // end else if (rawArr.length > 0)
      }
      logAdversarial('🔄', '细纲师', '骨架', null, `骨架解析失败，第${attempt}次重试...`)
      logAgentOutput('Chronicler', '骨架', rawContent || '(无输出)', false)
    } catch (e: any) {
      logAdversarial('🔄', '细纲师', '骨架', null, `骨架生成失败: ${e.message}，第${attempt}次重试...`)
    } finally {
      unlisteners.forEach(u => u())
    }
    await new Promise(r => setTimeout(r, 3000))
  }

  logAdversarial('❌', '细纲师', '骨架', null, `${MAX_ATTEMPTS}次尝试全部失败`)
  planGenStatus.value = '❌ 骨架生成失败'
  return []
}

// ===== ★ 单章场景展开（从骨架生成详细场景） =====
async function expandChapterScenes(skeleton: ChapterSkeleton, chapterIndex: number, prevSummary: string): Promise<ChapterPlan | null> {
  const prompt = `你是网文细纲师。根据章节骨架，展开详细的场景规划。

【作品】${outlineData.value.title || '未命名'}
【章节】第${chapterIndex + 1}章：${skeleton.title}
【摘要】${skeleton.summary}
【节奏】${skeleton.pace}
【钩子】${skeleton.hook}
【伏笔提示】${skeleton.foreshadow_hint}
【上章摘要】${prevSummary || '（第一章）'}

【输出格式】严格JSON对象，不要markdown代码块：
{
  "scenes": [
    {
      "location": "场景地点",
      "characters": ["角色1"],
      "action": "核心事件",
      "dialogue_hint": "对话提示",
      "emotional_beat": "情绪节拍",
      "foreshadow_plant": "埋伏笔 fs_xxx: 内容",
      "foreshadow_resolve": "收伏笔 fs_xxx: 回收方式"
    }
  ]
}

每章2-3个场景（宁少勿多，每个场景必须充分展开）。伏笔格式：埋笔/收笔 + fs_xxx: 内容。
**字数约束**：本章正文目标 3000-5000 中文字，场景数量和对话提示按此字数设计。`

  const result = await invokeStream('planner', {
    system: withBibleSystem('你是网文细纲师。输出严格JSON对象，不要markdown代码块。'),
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.6,
    maxTokens: 393216, // ★ DeepSeek V4 Pro 384K，拉满
    thinking: { type: 'disabled' },  // 细纲师不需要thinking，走Flash非思考模式
  })

  if (!result.success) {
    logAgentOutput('Chronicler', `展开第${chapterIndex+1}章`, result.content || '(无输出)', false)
    return null
  }

  const cleaned = filterThinkingContent(result.content)
  logAgentOutput('Chronicler', `展开第${chapterIndex+1}章`, result.content, true)
  try {
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      const raw = JSON.parse(jsonMatch[0])
      const scenes = Array.isArray(raw.scenes) ? raw.scenes.map((s: any) => ({
        location: s.location || '',
        characters: Array.isArray(s.characters) ? s.characters : [],
        action: s.action || '',
        dialogue_hint: s.dialogue_hint || '',
        emotional_beat: s.emotional_beat || '',
        foreshadow_plant: s.foreshadow_plant || '',
        foreshadow_resolve: s.foreshadow_resolve || '',
      })) : []
      return {
        title: skeleton.title,
        scenes,
        pace: skeleton.pace,
        hook: skeleton.hook,
        transition_in: skeleton.transition_in,
        target_words: 3000,
        state_before: '',
        state_after: '',
        core_change: '',
        drives_next: '',
        events: scenes.map((s: any) => s.action || ''),
        mood: scenes.length > 0 ? scenes[0].emotional_beat || '' : '',
        chars: [...new Set<string>(scenes.flatMap((s: any) => Array.isArray(s.characters) ? s.characters : []))],
      }
    }
  } catch (e) {}
  return null
}

// ===== ★ 卷级摘要生成（方案C：逐章动态规划的基础） =====
async function generateActSummary(actIndex: number): Promise<string> {
  const acts = outlineData.value.acts || []
  const act = acts[actIndex]
  if (!act) return ''

  const outActs = buildFullOutline()
  const actSummary = act.summary || act.detail || ''
  const prevSummary = chapterSummaries.value.length > 0
    ? chapterSummaries.value.slice(-5).join('\n')
    : '（首卷，无前文摘要）'

  // 联网搜索
  let searchRef = ''
  try {
    const topics = extractSearchTopics(actSummary)
    if (topics.length > 0) {
      const results: string[] = []
      for (const t of topics.slice(0, 3)) {
        try {
          const r = await searchWebRaw(t, 3)
          const p = JSON.parse(r)
          if (p.results?.length) {
            results.push(`[${t}] ` + p.results.map((x: any) => `${x.title}: ${x.snippet}`).join(' | '))
          }
        } catch {}
      }
      if (results.length) searchRef = '\n\n【参考资料】\n' + results.join('\n')
    }
  } catch {}

  const prompt = `你是网文策划师。根据大纲中第${actIndex + 1}卷的内容，生成该卷的详细摘要，用于后续逐章动态规划。${searchRef}

【作品】${outlineData.value.title || '未命名'}
【第${actIndex + 1}卷标题】${act.title || `第${actIndex + 1}卷`}
【第${actIndex + 1}卷大纲】
${actSummary}

【完整大纲（上下文）】
${outActs}

【前文摘要】
${prevSummary}

【任务】
生成该卷的详细摘要，包含：
1. 核心冲突和矛盾主线
2. 主要角色弧（每个主要角色在本卷的起点→终点）
3. 关键情节节点（5-8个必须发生的情节点，按顺序）
4. 情绪走向（开头→中段→结尾的情绪曲线）
5. 伏笔计划（本卷要埋的新伏笔+要收的旧伏笔）
6. 世界设定要点（本卷涉及的新设定/地点/势力）

【输出格式】纯文本，用标题分段，不要JSON。` +
    `\n\n**严格要求**：摘要必须足够详细，使细纲师能基于它为每一章生成具体场景。至少800字。`

  logAdversarial('📋', '细纲师', `第${actIndex + 1}卷摘要`, null, '生成卷级摘要...')
  isPlanStreaming.value = true

  try {
    const result = await invokeStream('planner', {
      system: withBibleSystem('你是网文策划师，擅长分析剧本结构和规划章节。输出详细、结构化的卷级摘要。'),
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.6,
      maxTokens: 65536,
      thinking: { type: 'disabled' },
    })

    isPlanStreaming.value = false
    if (result.success) {
      const cleaned = filterThinkingContent(result.content)
      logAdversarial('✅', '细纲师', `第${actIndex + 1}卷摘要`, null, `生成完成 (${cleaned.length}字)`)
      return cleaned
    }
  } catch (e: any) {
    logAdversarial('❌', '细纲师', `第${actIndex + 1}卷摘要`, null, `失败: ${e.message}`)
  }
  isPlanStreaming.value = false
  return actSummary // 降级：用原始大纲
}

// ===== ★ 逐章动态规划（方案C核心） =====
async function generateChapterPlanDynamic(
  actSummary: string,
  chapterIndex: number,
  actIndex: number,
  startIndex: number
): Promise<ChapterPlan | null> {
  const outActs = buildFullOutline()
  const contextStr = buildWriterContext(chapterIndex)
  const isFirst = chapterIndex === 0
  const transitionLine = isFirst ? '' : '  "transition_in": "与上一章的衔接方式",'
  const transitionNote = isFirst ? '' : '\n【衔接要求】必须自然承接上一章末尾，不得跳过时间或换场景。'

  // 搜索
  let searchRef = ''
  try {
    const topics = extractSearchTopics(actSummary)
    if (topics.length > 0) {
      const results: string[] = []
      for (const t of topics.slice(0, 2)) {
        try {
          const r = await searchWebRaw(t, 2)
          const p = JSON.parse(r)
          if (p.results?.length) results.push(`[${t}] ` + p.results.map((x: any) => x.snippet).join(' | '))
        } catch {}
      }
      if (results.length) searchRef = '\n【参考资料】' + results.join('\n')
    }
  } catch {}

  const prompt = `# 任务
为《${outlineData.value.title || '未命名'}》第${chapterIndex + 1}章生成细纲。本章属于第${actIndex + 1}卷。

# 输入
- 作品：${outlineData.value.title || '未命名'}
- 卷级摘要：\n${actSummary}
${searchRef}
- 完整大纲（上下文）：\n${outActs}
- 前文实际内容：\n${contextStr}${transitionNote}

# 规则层级
## L1 强制（违反=不合格）
- 每章 2-3 个场景，宁少勿多，每个场景必须充分展开
- 正文目标 3000-5000 字
- 每个场景必须填写 cause（因）和 effect（果）：cause=承接前文什么，effect=导致后文什么
- 必须填写 state_before / state_after / core_change / drives_next
- core_change 必须是具体变化，禁止“关系更近了”“她成长了”等模糊表述，必须写明“XX从A状态变为B状态”
- 如果前文有未完成的遗留场景（见【上一章遗留场景】），必须优先完成

## L2 重要（违反扣大分）
- 章末钩子：悬念/转折/情感冲击
- 伏笔：新伏笔用 fs_xxx 编号
- 场景间必须有因果递进：场景1的effect→场景2的cause
- drives_next 必须让读者有“必须看下一章”的冲动，不是“故事还在继续”

## L3 优化（违反扣小分）
- 节奏（pace）与剧情匹配：冲突场景标“快”，铺垫标“慢”
- 场景地点合理，不频繁切换
- 对话提示具体不笼统

# 输出格式
严格JSON，不要markdown代码块：
{
  "title": "章节标题",
  "pace": "快/中/慢",
  "hook": "章末钩子",
  "transition_in": "衔接方式",
  "target_words": 4000,
  "outline_progress": 0.35,
  "state_before": "本章开始前：角色关系/局势/已知信息",
  "state_after": "本章结束后：什么改变了（不可逆）",
  "core_change": "XX从A状态变为B状态",
  "drives_next": "本章结局如何迫使读者翻页",
  "scenes": [
    {
      "location": "场景地点",
      "characters": ["角色1"],
      "action": "核心事件",
      "dialogue_hint": "对话提示",
      "emotional_beat": "情绪节拍",
      "foreshadow_plant": "埋伏笔 fs_xxx: 内容",
      "foreshadow_resolve": "收伏笔 fs_xxx: 方式",
      "cause": "因：承接前文什么（具体事件/悬念/信息）",
      "effect": "果：导致什么变化（新信息/关系变化/局势转变）"
    }
  ]
}

⚠️ outline_progress：仔细对比大纲每卷情节，评估已覆盖比例，不要盲目给高值！
⚠️ cause/effect 必须具体：“因：上章陈默发现密道入口”而非“因：承接前文”`

  let planAttempt = 0
  const MAX_PLAN_ATTEMPTS = 10 // ★ P0修复：无界循环加安全上限
  while (planAttempt < MAX_PLAN_ATTEMPTS) {
    planAttempt++
    try {
      const result = await invokeStream('planner', {
        system: withBibleSystem('你是网文细纲师。输出严格JSON，不要markdown代码块。scenes最多5个，每个scene的action/dialogue_hint/emotional_beat各不超过30字，cause/effect各不超过50字。每个scene必须有cause和effect字段，整章必须有state_before/state_after/core_change/drives_next字段。'),
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.6,
        maxTokens: 65536,
        thinking: { type: 'disabled' },
      })

      if (result.success) {
        const cleaned = filterThinkingContent(result.content)
        const parsed = parseJsonRobust<ChapterPlan>(cleaned)
        if (parsed && parsed.title) {
          parsed.actIndex = actIndex
          const progressInfo = parsed.outline_progress != null ? ` · 大纲进度${(parsed.outline_progress * 100).toFixed(0)}%` : ''
          logAdversarial('✅', '细纲', `第${chapterIndex + 1}章`, null, `${parsed.title}${progressInfo}`)
          return parsed
        } else {
          logAdversarial('🔄', '重试', `第${chapterIndex + 1}章`, null, `JSON解析失败(第${planAttempt}次)，内容前200字: ${cleaned.substring(0, 200)}`)
        }
      } else {
        logAdversarial('🔄', '重试', `第${chapterIndex + 1}章`, null, `invokeStream失败(第${planAttempt}次): ${result.error || '未知错误'}`)
      }
    } catch (e: any) {
      logAdversarial('🔄', '重试', `第${chapterIndex + 1}章`, null, `异常(第${planAttempt}次): ${e.message || String(e)}`)
    }
    await new Promise(r => setTimeout(r, 3000))
  }
  // ★ 超过最大重试次数，返回兜底细纲
  logAdversarial('❌', '细纲', `第${chapterIndex + 1}章`, null, `${MAX_PLAN_ATTEMPTS}次细纲生成全部失败，使用兜底标题`)
  return {
    title: `第${chapterIndex + 1}章`,
    scenes: [],
    pace: '中',
    hook: '',
    transition_in: '',
    target_words: 3000,
    state_before: '',
    state_after: '',
    core_change: '',
    drives_next: '',
    outline_progress: undefined,
    events: [],
    mood: '',
    chars: [],
    actIndex,
  } as ChapterPlan
}

// ===== ★ 全文细纲生成（DeepSeek一次性生成，利用1M上下文+384K输出）=====
// ★ 使用直接事件监听，不走 invokeStream 的重试逻辑，避免 content 被清空
async function generateAllChapterPlans(): Promise<ChapterPlan[]> {
  logAdversarial('📋', '细纲师', '全文', null, '开始全文细纲生成流程...')

  // Step 1: LLM 分析故事规模
  const analysis = await analyzeStoryScale()

  // Step 2: 直接生成细纲（含场景）
  isPlanStreaming.value = true
  const plans = await generateChapterPlans(analysis.targetChapters)
  isPlanStreaming.value = false

  logAdversarial('✅', '细纲师', '全文', null, `全文细纲完成！共${plans.length}章（目标${analysis.targetChapters}章）`)
  return plans
}

// ===== ★ 按卷生成细纲（新流程：分析师定卷次→细纲师按卷写） =====
async function generateActChapterPlans(actIndex: number, actChapterCount: number, startIndex: number): Promise<ChapterPlan[]> {
  const acts = outlineData.value.acts || []
  const act = acts[actIndex]
  if (!act) {
    logAdversarial('❌', '细纲师', `第${actIndex + 1}卷`, null, `卷不存在`)
    return []
  }

  const outActs = buildFullOutline()
  const prevSummary = chapterSummaries.value.length > 0
    ? chapterSummaries.value.slice(-3).join('\n')
    : '（首卷，无前文摘要）'

  logAdversarial('📋', '细纲师', `第${actIndex + 1}卷`, null, `开始生成第${actIndex + 1}卷细纲（${actChapterCount}章）...`)
  isPlanStreaming.value = true

  const MAX_ATTEMPTS = 5
  let allPlans: ChapterPlan[] = []

  // ★ 先尝试一次性生成（DeepSeek V4 Flash 384K输出，足够装下全部章节）
  const actSummary = act.summary || act.detail || ''
  // ★ 细纲师联网搜索：从大纲内容提取关键主题，自动搜索补充资料
  let searchRef = ''
  try {
    const topics = extractSearchTopics(actSummary)
    if (topics.length > 0) {
      logAdversarial('🔍', '搜索', '细纲师', null, `自动搜索: ${topics.join('; ')}`)
      const results: string[] = []
      for (const t of topics.slice(0, 3)) {
        try {
          const r = await searchWebRaw(t, 3)
          const p = JSON.parse(r)
          if (p.results?.length) {
            results.push(`[${t}] ` + p.results.map((x: any) => `${x.title}: ${x.snippet}`).join(' | '))
          }
        } catch {}
      }
      if (results.length) {
        searchRef = '\n\n【参考资料（来自网络搜索）】\n' + results.join('\n')
        logAdversarial('🔍', '搜索', '细纲师', null, `找到${results.length}条参考资料`)
      }
    }
  } catch (e: any) {
    logAdversarial('⚠️', '搜索', '细纲师', null, `预搜索失败: ${e.message}`)
  }

  const oneShotPrompt = `# 任务
一次性生成《${outlineData.value.title || '未命名'}》第${actIndex + 1}卷全部${actChapterCount}章细纲。

# 输入
- 作品：${outlineData.value.title || '未命名'}
- 核心创意：${outlineData.value.premise || ''}
- 第${actIndex + 1}卷标题：${act.title || `第${actIndex + 1}卷`}
- 第${actIndex + 1}卷大纲：\n${actSummary}
- 完整大纲（上下文）：\n${outActs}
- 前文摘要：\n${prevSummary}
${searchRef}

# 规则层级
## L1 强制（违反=不合格）
- 每章 2-3 个场景，宁少勿多，每个场景必须充分展开
- 每章正文目标 3000-5000 字，target_words 设为 3000-5000
- **因果链（最关键）**：每章必须填写 state_before / state_after / core_change / drives_next
- **场景因果**：每个scene必须有cause（承接什么）和effect（导致什么变化）
- core_change必须具体：“XX从A状态变为B状态”，禁止模糊
- 严格围绕本卷大纲内容展开，不超出本卷范围
- 全书共${actChapterPlan.value.length}卷，这是第${actIndex + 1}卷，从第${startIndex + 1}章开始

## L2 重要（违反扣大分）
- 伏笔：新伏笔用 fs_xxx 编号，回收注明编号
- 章末钩子：悬念/转折/情感冲击
- 章首与上章衔接（transition_in具体不笼统）
- 相邻章节的state_after→下一章state_before必须连贯
- drives_next必须制造“必须翻页”的冲动

## L3 优化
- 进度评估：最后一章的outline_progress反映写完本卷后大纲整体覆盖进度
- 节奏（pace）与剧情匹配
- 场景地点合理，不频繁切换

# 输出格式
严格JSON数组，不要markdown代码块：
[
  {
    "title": "章节标题",
    "pace": "快/中/慢",
    "hook": "章末钩子",
    "transition_in": "与上章衔接方式",
    "target_words": 4000,
    "outline_progress": 0.35,
    "state_before": "本章开始前：角色关系/局势/已知信息",
    "state_after": "本章结束后：什么改变了（不可逆）",
    "core_change": "XX从A状态变为B状态",
    "drives_next": "本章结局如何迫使读者翻页",
    "scenes": [
      {
        "location": "场景地点",
        "characters": ["角色1"],
        "action": "核心事件",
        "dialogue_hint": "对话提示",
        "emotional_beat": "情绪节拍",
        "foreshadow_plant": "埋伏笔 fs_xxx: 内容",
        "foreshadow_resolve": "收伏笔 fs_xxx: 回收方式",
        "cause": "因：承接前文什么",
        "effect": "果：导致什么变化"
      }
    ]
  }
]

⚠️ JSON数组长度必须 = ${actChapterCount}。输出完成后自查数量。`

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    planGenStatus.value = `📝 细纲师第${actIndex + 1}卷（一次性${actChapterCount}章，第${attempt}次）...`
    planGenPhase.value = `第${actIndex + 1}卷细纲`
    logAdversarial('📋', '细纲师', `第${actIndex + 1}卷`, null, `一次性生成${actChapterCount}章（第${attempt}次）...`)

    try {
      const result = await invokeStream('planner', {
        system: withBibleSystem('你是网文细纲师。输出严格JSON数组，不要markdown代码块。'),
        messages: [{ role: 'user', content: oneShotPrompt }],
        temperature: 0.6,
        maxTokens: 393216,
        thinking: { type: 'disabled' },  // DeepSeek V4 Flash 非思考模式，384K全给输出
      })

      if (result.success) {
        const cleaned = filterThinkingContent(result.content)
        const rawArr = parseJsonRobust<any[]>(cleaned)
        if (Array.isArray(rawArr) && rawArr.length > 0) {
          allPlans = rawArr.map((item: any, idx: number) => ({
            title: item.title || `第${startIndex + idx + 1}章`,
            scenes: (item.scenes || []).map((s: any) => ({
              location: s.location || '',
              characters: s.characters || [],
              action: s.action || '',
              dialogue_hint: s.dialogue_hint || '',
              emotional_beat: s.emotional_beat || '',
              foreshadow_plant: s.foreshadow_plant || '',
              foreshadow_resolve: s.foreshadow_resolve || '',
              cause: s.cause || '',
              effect: s.effect || '',
            })),
            pace: item.pace || '中',
            hook: item.hook || '',
            transition_in: item.transition_in || '',
            target_words: item.target_words || 4000,
            state_before: item.state_before || '',
            state_after: item.state_after || '',
            core_change: item.core_change || '',
            drives_next: item.drives_next || '',
            outline_progress: item.outline_progress,
            events: [],
            mood: '',
            chars: [],
            actIndex: actIndex,
          }))
          const minAcceptable = Math.floor(actChapterCount * 0.7)
          if (allPlans.length >= minAcceptable) {
            logAdversarial('✅', '细纲师', `第${actIndex + 1}卷`, null, `一次性完成！${allPlans.length}章（目标${actChapterCount}章）`)
            break
          }
          logAdversarial('🔄', '细纲师', `第${actIndex + 1}卷`, null, `数量不足：${allPlans.length}/${actChapterCount}章（需>=${minAcceptable}），第${attempt}次重试...`)
          allPlans = []
          continue
        }
        logAdversarial('🔄', '细纲师', `第${actIndex + 1}卷`, null, `JSON解析失败，第${attempt}次重试...`)
      } else {
        logAdversarial('🔄', '细纲师', `第${actIndex + 1}卷`, null, `流式失败: ${result.error}，第${attempt}次重试...`)
      }
    } catch (e: any) {
      logAdversarial('🔄', '细纲师', `第${actIndex + 1}卷`, null, `异常: ${e.message}，第${attempt}次重试...`)
    }
    await new Promise(r => setTimeout(r, 3000))
  }

  // ★ 一次性失败 → 回退分批模式
  if (allPlans.length === 0) {
    logAdversarial('⚠️', '细纲师', `第${actIndex + 1}卷`, null, `一次性生成失败，回退分批模式（15章/批）`)
    const BATCH_SIZE = 15
    const batchCount = Math.ceil(actChapterCount / BATCH_SIZE)

    for (let batch = 0; batch < batchCount; batch++) {
      const batchStart = batch * BATCH_SIZE
      const batchEnd = Math.min(batchStart + BATCH_SIZE, actChapterCount)
      const batchSize = batchEnd - batchStart
      const globalStartIdx = startIndex + batchStart
      const prevBatchTitles = allPlans.slice(-5).map((p, i) => `第${batchStart - 5 + i + 1}章: ${p.title}`).join('\n')
      let batchPlans: ChapterPlan[] = []

      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        planGenStatus.value = `📝 细纲师第${actIndex + 1}卷（分批${batch + 1}/${batchCount}，${batchSize}章，第${attempt}次）...`
        planGenPhase.value = `第${actIndex + 1}卷细纲-第${batch + 1}批`

        const batchHint = batch > 0 ? `\n【已生成前序章节】\n${prevBatchTitles}\n请从第${globalStartIdx + 1}章开始，接续前文自然展开。` : ''

        const prompt = `# 任务
生成《${outlineData.value.title || '未命名'}》第${actIndex + 1}卷第${batch + 1}批章节细纲（${batchSize}章）。

# 输入
- 作品：${outlineData.value.title || '未命名'}
- 核心创意：${outlineData.value.premise || ''}
- 第${actIndex + 1}卷标题：${act.title || `第${actIndex + 1}卷`}
- 第${actIndex + 1}卷大纲：\n${actSummary}
- 完整大纲（上下文）：\n${outActs}
- 前文摘要：\n${prevSummary}${batchHint}
${searchRef}

# 规则层级
## L1 强制（违反=不合格）
- 每章 2-3 个场景，宁少勿多，每个场景必须充分展开
- 每章正文目标 3000-5000 字，target_words 设为 3000-5000
- **因果链（最关键）**：每章必须填写 state_before / state_after / core_change / drives_next
- **场景因果**：每个scene必须有cause和effect
- core_change必须具体："XX从A状态变为B状态"，禁止模糊
- 严格围绕本卷大纲内容展开，不超出本卷范围
- 全书共${actChapterPlan.value.length}卷，这是第${actIndex + 1}卷，从第${globalStartIdx + 1}章开始

## L2 重要
- 伏笔：新伏笔用 fs_xxx 编号，回收注明编号
- 章末钩子：悬念/转折/情感冲击
- 章首与上章衔接
- 相邻章节state_after→下章state_before必须连贯
- drives_next必须制造翻页冲动

## L3 优化
- 最后一章outline_progress反映大纲整体覆盖进度

# 输出格式
严格JSON数组，不要markdown代码块：
[
  {
    "title": "章节标题",
    "pace": "快/中/慢",
    "hook": "章末钩子",
    "transition_in": "与上章衔接方式",
    "target_words": 4000,
    "outline_progress": 0.35,
    "state_before": "本章开始前状态",
    "state_after": "本章结束后状态（不可逆变化）",
    "core_change": "XX从A变为B",
    "drives_next": "迫使读者翻页的原因",
    "scenes": [
      {
        "location": "场景地点",
        "characters": ["角色1"],
        "action": "核心事件",
        "dialogue_hint": "对话提示",
        "emotional_beat": "情绪节拍",
        "foreshadow_plant": "埋伏笔 fs_xxx: 内容",
        "foreshadow_resolve": "收伏笔 fs_xxx: 方式",
        "cause": "因：承接前文什么",
        "effect": "果：导致什么变化"
      }
    ]
  }
]

⚠️ JSON数组长度必须 >= ${Math.floor(batchSize * 0.8)}。输出完成后自查数量。`

        try {
          const result = await invokeStream('planner', {
            system: withBibleSystem('你是网文细纲师。输出严格JSON数组，不要markdown代码块。'),
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.6,
            maxTokens: 393216,
            thinking: { type: 'disabled' },
          })

          if (result.success) {
            const cleaned = filterThinkingContent(result.content)
            const rawArr = parseJsonRobust<any[]>(cleaned)
            if (Array.isArray(rawArr) && rawArr.length > 0) {
              batchPlans = rawArr.map((item: any, idx: number) => ({
                title: item.title || `第${globalStartIdx + idx + 1}章`,
                scenes: (item.scenes || []).map((s: any) => ({
                  location: s.location || '',
                  characters: s.characters || [],
                  action: s.action || '',
                  dialogue_hint: s.dialogue_hint || '',
                  emotional_beat: s.emotional_beat || '',
                  foreshadow_plant: s.foreshadow_plant || '',
                  foreshadow_resolve: s.foreshadow_resolve || '',
                  cause: s.cause || '',
                  effect: s.effect || '',
                })),
                pace: item.pace || '中',
                hook: item.hook || '',
                transition_in: item.transition_in || '',
                target_words: item.target_words || 4000,
                outline_progress: item.outline_progress,
                state_before: item.state_before || '',
                state_after: item.state_after || '',
                core_change: item.core_change || '',
                drives_next: item.drives_next || '',
                events: [],
                mood: '',
                chars: [],
                actIndex: actIndex,
              }))
              const minAcceptable = Math.floor(batchSize * 0.7)
              if (batchPlans.length < minAcceptable) {
                logAdversarial('🔄', '细纲师', `第${actIndex + 1}卷`, null, `第${batch + 1}批数量不足：${batchPlans.length}章，目标${batchSize}章（最少${minAcceptable}），第${attempt}次重试...`)
                continue
              }
              allPlans.push(...batchPlans)
              logAdversarial('✅', '细纲师', `第${actIndex + 1}卷`, null, `第${batch + 1}批完成：${batchPlans.length}章`)
              break
            }
            logAdversarial('🔄', '细纲师', `第${actIndex + 1}卷`, null, `第${batch + 1}批JSON解析失败，第${attempt}次重试...`)
          } else {
            logAdversarial('🔄', '细纲师', `第${actIndex + 1}卷`, null, `第${batch + 1}批流式失败: ${result.error}，第${attempt}次重试...`)
          }
        } catch (e: any) {
          logAdversarial('🔄', '细纲师', `第${actIndex + 1}卷`, null, `第${batch + 1}批异常: ${e.message}，第${attempt}次重试...`)
        }
        await new Promise(r => setTimeout(r, 3000))
      }
      if (batch < batchCount - 1) await new Promise(r => setTimeout(r, 2000))
    }
  }

  // 追加到全局细纲列表
  allChapterPlans.value.push(...allPlans)
  await saveState()
  logAdversarial('✅', '细纲师', `第${actIndex + 1}卷`, null, `第${actIndex + 1}卷细纲完成：${allPlans.length}章（分析师计划${actChapterCount}章）`)

  // 全部失败则兜底
  if (allPlans.length === 0) {
    logAdversarial('⚠️', '细纲师', `第${actIndex + 1}卷`, null, `全部失败，用标题兜底`)
    for (let i = 0; i < actChapterCount; i++) {
      allPlans.push({ title: `第${startIndex + i + 1}章`, scenes: [], pace: '中', hook: '', transition_in: '', target_words: 3000, state_before: '', state_after: '', core_change: '', drives_next: '', events: [], mood: '', chars: [], actIndex })
    }
    allChapterPlans.value.push(...allPlans)
    await saveState()
  }

  isPlanStreaming.value = false
  return allPlans
}

// ===== ★ 直接生成细纲（含场景，无骨架中间层） =====
async function generateChapterPlans(targetChapters: number, startIndex: number = 0): Promise<ChapterPlan[]> {
  const acts = outlineData.value.acts || []
  const outActs = buildFullOutline()

  const plans: ChapterPlan[] = []
  const BATCH_SIZE = 15  // 每批最多15章，MiniMax maxTokens=16384，确保单次LLM输出可控
  const MAX_ATTEMPTS_PER_BATCH = 3
  const totalBatches = Math.ceil(targetChapters / BATCH_SIZE)

  // 分批生成细纲
  for (let batchIdx = 0; batchIdx < totalBatches; batchIdx++) {
    const batchStart = batchIdx * BATCH_SIZE
    const batchEnd = Math.min(batchStart + BATCH_SIZE, targetChapters)
    const batchTarget = batchEnd - batchStart
    const prevPlansSummary = plans.length > 0
      ? plans.slice(-3).map((p, i) => `第${plans.length - 3 + i + 1}章「${p.title}」: ${p.scenes.map(s => s.action).filter(Boolean).join('→')}`).join('\n')
      : '（首批，无前文）'

    let batchPlans: ChapterPlan[] = []
    for (let attempt = 1; attempt <= MAX_ATTEMPTS_PER_BATCH; attempt++) {
      planGenStatus.value = `📝 细纲师生成第${batchIdx+1}/${totalBatches}批（${batchTarget}章，第${attempt}次）...`
      planGenPhase.value = '细纲生成'

      const prompt = `# 任务
生成《${outlineData.value.title || '未命名'}》第${batchStart+1}-${batchEnd}章细纲。

# 输入
- 作品：${outlineData.value.title || '未命名'}
- 核心创意：${outlineData.value.premise || ''}
- 大纲：\n${outActs}
- 前文细纲：\n${prevPlansSummary}

# 规则层级
## L1 强制（违反=不合格）
- 每章 2-3 个场景，宁少勿多，每个场景必须充分展开
- 每章正文目标 3000-5000 字，target_words 设为 3000-5000
- **因果链**：每章必须填写 state_before / state_after / core_change / drives_next
- **场景因果**：每个scene必须有cause和effect
- core_change必须具体："XX从A状态变为B状态"
- 按照大纲每卷的剧情密度分配章节数，冲突密集的卷多分章
- 这是第${batchIdx+1}/${totalBatches}批，从第${batchStart+1}章开始

## L2 重要
- 伏笔：新伏笔用 fs_xxx 编号，回收注明编号
- 章末钩子 + 章首衔接
- 相邻章节state_after→下章state_before连贯

# 输出格式
严格JSON数组，不要markdown代码块：
[
  {
    "title": "章节标题",
    "pace": "快/中/慢",
    "hook": "章末钩子",
    "transition_in": "与上章衔接方式",
    "target_words": 4000,
    "state_before": "本章开始前状态",
    "state_after": "本章结束后状态（不可逆变化）",
    "core_change": "XX从A变为B",
    "drives_next": "迫使读者翻页的原因",
    "scenes": [
      {
        "location": "场景地点",
        "characters": ["角色1"],
        "action": "核心事件",
        "dialogue_hint": "对话提示",
        "emotional_beat": "情绪节拍",
        "foreshadow_plant": "埋伏笔 fs_xxx: 内容",
        "foreshadow_resolve": "收伏笔 fs_xxx: 方式",
        "cause": "因：承接前文什么",
        "effect": "果：导致什么变化"
      }
    ]
  }
]

⚠️ JSON数组长度必须 >= ${Math.floor(batchTarget * 0.8)}。输出完成后自查数量。`

      try {
        const result = await invokeStream('planner', {
          system: withBibleSystem('你是网文细纲师。输出严格JSON数组，不要markdown代码块。'),
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.6,
          maxTokens: 393216,
          thinking: { type: 'disabled' },  // 细纲师不需要thinking，走Flash非思考模式
        })

        if (result.success) {
          const cleaned = filterThinkingContent(result.content)
          const rawArr = parseJsonRobust<any[]>(cleaned)
          if (Array.isArray(rawArr) && rawArr.length > 0) {
            batchPlans = rawArr.map((item: any, idx: number) => ({
              title: item.title || `第${batchStart + idx + 1}章`,
              scenes: (item.scenes || []).map((s: any) => ({
                location: s.location || '',
                characters: s.characters || [],
                action: s.action || '',
                dialogue_hint: s.dialogue_hint || '',
                emotional_beat: s.emotional_beat || '',
                foreshadow_plant: s.foreshadow_plant || '',
                foreshadow_resolve: s.foreshadow_resolve || '',
                cause: s.cause || '',
                effect: s.effect || '',
              })),
              pace: item.pace || '中',
              hook: item.hook || '',
              transition_in: item.transition_in || '',
              target_words: item.target_words || 4000,
              outline_progress: item.outline_progress,
              state_before: item.state_before || '',
              state_after: item.state_after || '',
              core_change: item.core_change || '',
              drives_next: item.drives_next || '',
              events: [],
              mood: '',
              chars: [],
            }))
            plans.push(...batchPlans)
            allChapterPlans.value = [...plans]
            await saveState()
            logAdversarial('✅', '细纲师', '', null, `第${batchIdx+1}批完成：${batchPlans.length}章（累计${plans.length}/${targetChapters}章）`)
            break
          }
          logAdversarial('🔄', '细纲师', '', null, `JSON解析失败(${result.content?.length || 0}字符)，第${attempt}次重试...`)
        } else {
          logAdversarial('🔄', '细纲师', '', null, `流式失败: ${result.error}，第${attempt}次重试...`)
        }
      } catch (e: any) {
        logAdversarial('🔄', '细纲师', '', null, `异常: ${e.message}，第${attempt}次重试...`)
      }
      await new Promise(r => setTimeout(r, 3000))
    }  // end of attempt loop

    // 本批全部失败则兜底
    if (batchPlans.length === 0) {
      logAdversarial('⚠️', '细纲师', '', null, `第${batchIdx+1}批${MAX_ATTEMPTS_PER_BATCH}次全部失败，用标题兜底`)
      for (let i = 0; i < batchTarget; i++) {
        plans.push({ title: `第${batchStart + i + 1}章`, scenes: [], pace: '中', hook: '', transition_in: '', target_words: 3000, state_before: '', state_after: '', core_change: '', drives_next: '', events: [], mood: '', chars: [] })
      }
      allChapterPlans.value = [...plans]
      await saveState()
    }
  }  // end of batch loop

  // 不再做事件拆分——方案C下每章动态规划，按需在审核阶段根据字数超标才拆分
  // 删除 expandDenseEvents：它导致拆分章节被插到错误位置，且标题混乱
  planGenStatus.value = `✅ 细纲生成完成！共${plans.length}章`
  planGenPhase.value = '完成'
  expandProgress.value = []
  return plans
}

// expandDenseEvents 已删除——细纲阶段批量拆分导致章节顺序混乱
// 拆分现在只在审核阶段根据实际字数超标才执行，插入位置准确


// ===== ★ 两阶段生成（fallback）=====
async function generateAllChapterPlansTwoPhase(): Promise<ChapterPlan[]> {
  logAdversarial('📋', '细纲师', '全文', null, '开始两阶段生成（骨架→逐章展开）...')

  const skeletons = await generateChapterSkeletons()
  if (!skeletons || skeletons.length === 0) {
    logAdversarial('❌', '细纲师', '全文', null, '骨架生成失败')
    return []
  }

  const plans: ChapterPlan[] = []
  for (let i = 0; i < skeletons.length; i++) {
    const sk = skeletons[i]
    const prevSummary = i > 0 ? skeletons[i - 1].summary : ''
    logAdversarial('📋', '细纲师', `第${i + 1}/${skeletons.length}章`, null, `展开场景: ${sk.title}`)

    let plan: ChapterPlan | null = null
    let retry = 0
    while (!plan && retry < 3) {
      retry++
      plan = await expandChapterScenes(sk, i, prevSummary)
      if (!plan) {
        logAdversarial('🔄', '细纲师', `第${i + 1}章`, null, `场景展开失败，第${retry}次重试...`)
        await new Promise(r => setTimeout(r, 3000))
      }
    }

    if (plan) {
      plans.push(plan)
      logAdversarial('✅', '细纲师', `第${i + 1}章`, null, `${plan.title} — ${plan.scenes.length}个场景`)
    } else {
      plans.push({
        title: sk.title,
        scenes: [],
        pace: sk.pace,
        hook: sk.hook,
        transition_in: sk.transition_in,
        target_words: 3000,
        state_before: '',
        state_after: '',
        core_change: '',
        drives_next: '',
        events: [],
        mood: '',
        chars: [],
      })
      logAdversarial('⚠️', '细纲师', `第${i + 1}章`, null, `${sk.title} — 场景展开失败，使用骨架`)
    }
  }

  logAdversarial('✅', '细纲师', '全文', null, `两阶段细纲完成！共${plans.length}章`)
  return plans
}

// ===== ★ 单章细纲生成（fallback用） =====
async function generateChapterPlan(chapterIndex: number): Promise<ChapterPlan | null> {
  logAdversarial('📋', '细纲', `第${chapterIndex + 1}章`, null, '生成章节细纲...')

  let planAttempt = 0
  const MAX_PLAN_ATTEMPTS = 10 // ★ P0修复：无界循环加安全上限
  while (planAttempt < MAX_PLAN_ATTEMPTS) {
    planAttempt++
  const outActs = buildFullOutline()
  const contextStr = buildWriterContext(chapterIndex)

  // ★ 第一章跳过衔接要求
  const isFirst = chapterIndex === 0
  const transitionLine = isFirst ? '' : '  "transition_in": "与上一章的衔接方式（如何自然过渡）",'
  const transitionNote = isFirst ? '' : '\n【衔接要求】必须自然承接上一章末尾，给出具体衔接方式。'

  const prompt = `你是网文细纲师。根据大纲和当前进度，为下一章生成详细的章节细纲，并评估大纲覆盖进度。

【作品】${outlineData.value.title || '未命名'}
【核心创意】${outlineData.value.premise || ''}
【剧本大纲】
${outActs}

【当前进度】
已完成${chapterIndex}章。
${contextStr}${transitionNote}

【任务】为第${chapterIndex + 1}章生成细纲。

★ 标题规则：章节标题必须是简洁的网文风标题（如“笼中之鸟”、“血月前夕”），禁止包含“第N章/集/卷”等编号前缀。

【输出格式】严格JSON，不要带markdown代码块：
{
  "title": "章节标题",
  "scenes": [
    {
      "location": "场景地点",
      "characters": ["出场角色1", "出场角色2"],
      "action": "场景核心事件/动作",
      "dialogue_hint": "关键对话提示（如角色A质问角色B某事）",
      "emotional_beat": "情绪节拍（如：从压抑到爆发）",
      "foreshadow_plant": "埋伏笔（格式fs_xxx: 内容，无则空字符串）",
      "foreshadow_resolve": "收伏笔（格式fs_xxx: 回收方式，无则空字符串）"
    }
  ],
  "pace": "节奏（快/中/慢）",
  "hook": "章末钩子（让读者想继续看的悬念/转折）",
${transitionLine}
  "target_words": 3000,
  "outline_progress": 0.35
}

⚠️ outline_progress: 仔细对比大纲内容，评估写完本章后大纲已被覆盖的比例(0.0-1.0)。不要盲目给高值！`

  const result = await invokeStream('planner', {
    system: withBibleSystem('你是网文细纲师。输出严格JSON格式，不要带markdown代码块标记。scenes至少包含2个场景。'),
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.6,
    maxTokens: 393216, // ★ DeepSeek V4 Pro 384K，拉满
    thinking: { type: 'disabled' },  // 细纲师不需要thinking，走Flash非思考模式
  })

  if (!result.success) {
    logAdversarial('🔄', '重试', `第${chapterIndex + 1}章`, null, `细纲生成失败，第${planAttempt}次重试...`)
    await new Promise(r => setTimeout(r, 3000))
    continue
  }

  const cleaned = filterThinkingContent(result.content)
  try {
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      const raw = JSON.parse(jsonMatch[0])
      const plan: ChapterPlan = {
        title: raw.title || `第${chapterIndex + 1}章`,
        scenes: Array.isArray(raw.scenes) ? raw.scenes.map((s: any) => ({
          location: s.location || '',
          characters: Array.isArray(s.characters) ? s.characters : [],
          action: s.action || '',
          dialogue_hint: s.dialogue_hint || '',
          emotional_beat: s.emotional_beat || '',
          foreshadow_plant: s.foreshadow_plant || '',
          foreshadow_resolve: s.foreshadow_resolve || '',
          cause: s.cause || '',
          effect: s.effect || '',
        })) : [],
        pace: raw.pace || '中',
        hook: raw.hook || '',
        transition_in: raw.transition_in || '',
        target_words: raw.target_words || 3000,
        state_before: raw.state_before || '',
        state_after: raw.state_after || '',
        core_change: raw.core_change || '',
        drives_next: raw.drives_next || '',
        outline_progress: raw.outline_progress,
        events: Array.isArray(raw.scenes) ? raw.scenes.map((s: any) => s.action || '') : [],
        mood: Array.isArray(raw.scenes) && raw.scenes.length > 0 ? raw.scenes[0].emotional_beat || '' : '',
        chars: Array.isArray(raw.scenes) ? [...new Set<string>(raw.scenes.flatMap((s: any) => Array.isArray(s.characters) ? s.characters : []))] : [],
      }
      logAdversarial('📋', '细纲', `第${chapterIndex + 1}章`, null, `${plan.title} | ${plan.scenes.length}场景 | ${plan.pace}节奏 | 钩子:${plan.hook?.slice(0,20)}`)
      return plan
    }
  } catch (e: any) {
    logAdversarial('🔄', '重试', `第${chapterIndex + 1}章`, null, `JSON解析异常(第${planAttempt}次): ${e.message || String(e)}`)
  }

  logAdversarial('🔄', '重试', `第${chapterIndex + 1}章`, null, `细纲解析失败(第${planAttempt}次)，重试...`)
  await new Promise(r => setTimeout(r, 3000))
  } // end while
  // ★ 超过最大重试次数，返回 null
  logAdversarial('❌', '细纲', `第${chapterIndex + 1}章`, null, `${MAX_PLAN_ATTEMPTS}次细纲生成全部失败`)
  return null
}

// ===== ★ 大纲覆盖度检查（基于细纲师评估 + 章节进度）=====
async function checkOutlineCoverage(): Promise<number> {
  const acts = outlineData.value.acts
  if (!acts || acts.length === 0) return 1 // 无大纲视为已覆盖

  const approvedChapters = chapters.value.filter(c => c.status === 'approved')
  if (approvedChapters.length === 0) return 0

  // ★ 优先使用细纲师的 outline_progress 评估值
  // 找最近一章有 outline_progress 的计划
  let latestProgress: number | null = null
  for (let i = allChapterPlans.value.length - 1; i >= 0; i--) {
    const plan = allChapterPlans.value[i]
    if (plan?.outline_progress != null && plan.outline_progress > 0) {
      latestProgress = plan.outline_progress
      break
    }
  }

  if (latestProgress != null) {
    // 章节进度为主（70%权重）+ 细纲师评估为辅（30%权重）
    // 细纲师估算容易虚高（如写9章报35%），以实际进度为主更准确
    const targetChapters = planAnalysisResult.value?.targetChapters
      || actChapterPlan.value.reduce((sum, a) => sum + (a.chapters || 0), 0)
      || (acts.length * 10)
    const chapterRatio = Math.min(approvedChapters.length / targetChapters, 1)
    // ★ LLM估算值不能超过章节进度的3倍（防止虚高）
    const cappedProgress = Math.min(latestProgress, chapterRatio * 3, 1)
    const coverage = chapterRatio * 0.7 + cappedProgress * 0.3
    return Math.max(0, Math.min(1, coverage))
  }

  // 兜底：无细纲师评估时，用章节进度
  const targetChapters = planAnalysisResult.value?.targetChapters
    || actChapterPlan.value.reduce((sum, a) => sum + (a.chapters || 0), 0)
    || (acts.length * 10)
  const chapterRatio = Math.min(approvedChapters.length / targetChapters, 1)
  return Math.max(0, Math.min(1, chapterRatio))
}

// ===== ★ 状态沉淀 =====
async function extractAndUpdateState(chapterIndex: number, chapterContent: string) {
  logAdversarial('📊', '状态', `第${chapterIndex + 1}章`, null, '提取状态变更...')

  const prompt = `分析以下章节内容，提取状态变更。输出严格JSON，不要带markdown代码块。

【章节内容】
${chapterContent.slice(0, 12000)}

【当前角色状态】
${JSON.stringify(characterStates.value, null, 2)}

【当前情节线】
${JSON.stringify(plotArcs.value, null, 2)}

【输出格式】
{
  "summary": "一章摘要（50字以内）",
  "characterUpdates": {
    "角色名": { "location": "新位置", "mood": "新心境", "status": "新状态", "knowledge": ["新获知信息"] }
  },
  "plotUpdates": [
    { "name": "情节线名", "progress": "新进度描述", "nextBeat": "下一节拍" }
  ]
}

只输出有变更的角色和情节线，不需要输出未变更的。`

  const result = await invokeStream('planner', {
    system: '你是状态追踪分析器。从小说章节中提取角色状态和情节线变更。输出严格JSON格式。',
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.3,
    maxTokens: 393216, // ★ DeepSeek V4 Pro 384K，拉满
  })

  if (!result.success) return

  const cleaned = filterThinkingContent(result.content)
  try {
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      const updates = JSON.parse(jsonMatch[0])

      // 更新摘要（回写到章节 + 全局列表）
      // ★ 防重复：如果章节已有相同摘要，不重复入库
      if (updates.summary) {
        const existingChapter = chapters.value[chapterIndex]
        const isDuplicate = existingChapter?.summary === updates.summary
        // 章节摘要：直接覆盖（以最新为准）
        if (existingChapter) {
          existingChapter.summary = updates.summary
        }
        // 全局列表：只在不是重复的情况下追加
        if (!isDuplicate) {
          chapterSummaries.value.push(updates.summary)
        }
      }

      // 更新角色状态
      if (updates.characterUpdates) {
        for (const [name, state] of Object.entries(updates.characterUpdates)) {
          const s = state as CharacterState
          characterStates.value[name] = {
            name,
            location: s.location || characterStates.value[name]?.location || '未知',
            mood: s.mood || characterStates.value[name]?.mood || '未知',
            knowledge: s.knowledge || characterStates.value[name]?.knowledge || [],
            status: s.status || characterStates.value[name]?.status || '正常',
          }
        }
      }

      // 更新情节线
      if (updates.plotUpdates) {
        for (const pu of updates.plotUpdates) {
          const existing = plotArcs.value.find(a => a.name === pu.name)
          if (existing) {
            existing.progress = pu.progress
            existing.nextBeat = pu.nextBeat
          } else {
            plotArcs.value.push({ name: pu.name, progress: pu.progress, nextBeat: pu.nextBeat })
          }
        }
      }

      logAdversarial('📊', '状态', `第${chapterIndex + 1}章`, null, `摘要:${updates.summary || '无'} | 角色更新:${Object.keys(updates.characterUpdates || {}).length} | 情节更新:${(updates.plotUpdates || []).length}`)
    }
  } catch (e) {
    logAdversarial('⚠️', '状态', `第${chapterIndex + 1}章`, null, '状态提取解析失败')
  }
}

// ===== ★ 史官撰写（使用章节计划+状态追踪） =====
async function callChroniclerForChapter(chapterIndex: number, plan: ChapterPlan | null): Promise<string> {
  isChroniclerStreaming.value = true

  const contextStr = buildWriterContext(chapterIndex)
  
  // ★ 细纲格式注入
  let planStr = ''
  if (plan) {
    planStr = `【章节细纲】
标题: ${plan.title}
节奏: ${plan.pace} | 目标字数: ${plan.target_words}
${plan.transition_in ? `衔接: ${plan.transition_in}` : ''}
${plan.hook ? `章末钩子: ${plan.hook}` : ''}
${plan.state_before ? `\n★ 章前状态: ${plan.state_before}` : ''}
${plan.state_after ? `★ 章后状态: ${plan.state_after}` : ''}
${plan.core_change ? `★ 核心变化: ${plan.core_change}` : ''}
${plan.drives_next ? `★ 驱动下章: ${plan.drives_next}` : ''}

场景规划：`
    plan.scenes.forEach((scene, si) => {
      planStr += `\n[场景${si + 1}] ${scene.location}
  角色: ${scene.characters.join(', ') || '无'}
  事件: ${scene.action}
  对话: ${scene.dialogue_hint}
  情绪: ${scene.emotional_beat}`
      if (scene.cause) planStr += `\n  ★ 因: ${scene.cause}`
      if (scene.effect) planStr += `\n  ★ 果: ${scene.effect}`
      if (scene.foreshadow_plant) planStr += `\n  埋笔: ${scene.foreshadow_plant}`
      if (scene.foreshadow_resolve) planStr += `\n  收笔: ${scene.foreshadow_resolve}`
    })
  }

  const targetWords = plan?.target_words || writingSettings.value.targetWords || 3000
  const minWords = Math.max(1800, Math.floor(targetWords * 0.8))
  const maxWords = Math.ceil(targetWords * 1.2)

  const systemMsg = buildChroniclerSystemMsg(targetWords, minWords, maxWords, factoryConfigStore.getStyleSystemMsg() || undefined)

  let userMsg = `请撰写《${outlineData.value.title || '未命名'}》`

  if (outlineData.value.premise) {
    userMsg += `\n\n【核心创意】${outlineData.value.premise}`
  }

  if (outlineData.value.acts) {
    userMsg += '\n\n【剧本大纲】'
    userMsg += '\n' + buildFullOutline()
  }

  userMsg += '\n\n' + contextStr

  if (planStr) {
    userMsg += '\n\n' + planStr
  }

  if (chapterIndex === 0) {
    userMsg += '\n\n【任务】撰写第一章，开篇要抓人，在前500字内建立悬念或冲突。请直接输出正文。'
  } else {
    userMsg += `\n\n【任务】撰写第${chapterIndex + 1}章。严格承接上一章内容，按照章节计划推动剧情。请直接输出正文。`
  }

  logAdversarial('✍️', '史官', `第${chapterIndex + 1}章`, null, `开始撰写${plan ? '(' + plan.title + ')' : ''}...`)

  // ★ 搜索循环：史官可请求搜索，最多2轮
  let searchContext = ''
  let finalContent = ''
  const MAX_SEARCH_ROUNDS = 2

  for (let searchRound = 0; searchRound <= MAX_SEARCH_ROUNDS; searchRound++) {
    const roundMsg = searchContext ? userMsg + '\n\n【搜索结果】' + searchContext : userMsg

    const result = await invokeStream('Chronicler', {
      system: systemMsg,
      messages: [{ role: 'user', content: roundMsg }],
      temperature: 0.8,
      maxTokens: 393216,
    })
    if (result.usage) projectStore.addChapterUsage(result.usage, { index: chapterIndex, title: plan?.title || `第${chapterIndex + 1}章` })

    isChroniclerStreaming.value = false
    if (!result.success) throw new Error(result.error || '史官撰写失败')

    const raw = filterThinkingContent(result.content)

    // 检测 <<SEARCH:query>> 标记
    const searchPattern = /^<<SEARCH:\s*(.+?)>>/gm
    const queries: string[] = []
    let match
    while ((match = searchPattern.exec(raw)) !== null) {
      queries.push(match[1].trim())
    }

    if (queries.length === 0 || searchRound === MAX_SEARCH_ROUNDS) {
      // 无搜索请求或已达上限，使用当前结果
      finalContent = raw.replace(/^<<SEARCH:.+?>>\s*$/gm, '').trim()
      break
    }

    // 执行搜索
    logAdversarial('🔍', '搜索', `第${chapterIndex + 1}章`, null, `史官请求搜索: ${queries.join('; ')}`)
    for (const q of queries) {
      try {
        const searchResult = await searchWebRaw(q, 3)
        const parsed = JSON.parse(searchResult)
        if (parsed.results && parsed.results.length > 0) {
          const snippets = parsed.results.map((r: any, i: number) =>
            `${i + 1}. ${r.title}: ${r.snippet}`
          ).join('\n')
          searchContext += `\n\n[搜索: ${q}]\n${snippets}`
          logAdversarial('🔍', '搜索', q, null, `找到${parsed.results.length}条结果`)
        } else {
          searchContext += `\n\n[搜索: ${q}] 未找到结果`
          logAdversarial('🔍', '搜索', q, null, '未找到结果')
        }
      } catch (e: any) {
        logAdversarial('⚠️', '搜索', q, null, `搜索失败: ${e.message}`)
      }
    }
    // 继续循环，让史官用搜索结果重写
    logAdversarial('✍️', '史官', `第${chapterIndex + 1}章`, null, `搜索完成，重新撰写...`)
  }

  const cleanedContent = finalContent

  // ★ 从正文提取摘要（【摘要】格式）
  let summary = ''
  const summaryMatch = cleanedContent.match(/【摘要】\s*(.+)/)
  if (summaryMatch) summary = summaryMatch[1].trim()
  // 移除摘要行，保留纯正文
  const bodyContent = cleanedContent.replace(/\n?【摘要】.*/, '').trim()

  // ★ 场景完成度检查：验证细纲中的场景是否都被写到
  if (plan?.scenes && plan.scenes.length > 0) {
    const pendingScenes: typeof plan.scenes = []
    for (const scene of plan.scenes) {
      // 用场景地点+角色+核心事件的关键词匹配
      const keywords = [scene.location, ...scene.characters, scene.action?.slice(0, 15)].filter(k => k && k.length > 1)
      const covered = keywords.some(kw => bodyContent.includes(kw!))
      if (!covered) {
        pendingScenes.push(scene)
      }
    }
    if (pendingScenes.length > 0) {
      logAdversarial('⚠️', '场景检查', `第${chapterIndex + 1}章`, null, `${pendingScenes.length}个场景未覆盖，将传递给下一章`)
    }
    // 存储到 chapter 对象
    if (chapters.value[chapterIndex]) {
      chapters.value[chapterIndex].pendingScenes = pendingScenes.length > 0 ? pendingScenes : undefined
    }
  }

  // ★ 从细纲提取伏笔（不依赖史官输出）
  const newForeshadowings: ForeshadowingItem[] = []
  const chPlan = chapters.value[chapterIndex]?.plan
  if (chPlan?.scenes) {
    for (const scene of chPlan.scenes) {
      // 埋笔
      if (scene.foreshadow_plant) {
        const plantMatch = scene.foreshadow_plant.match(/fs_(\w+)\s*[:：]\s*(.+)/)
        if (plantMatch) {
          const fsId = `fs_${plantMatch[1]}`
          if (!foreshadowings.value.find(f => f.id === fsId)) {
            newForeshadowings.push({
              id: fsId,
              content: plantMatch[2].trim(),
              placedChapter: chapterIndex,
              plannedResolveChapter: null,
              status: 'pending',
              resolvedChapter: null,
              resolvedContent: null
            })
          }
        }
      }
      // 收笔
      if (scene.foreshadow_resolve) {
        const resolveMatch = scene.foreshadow_resolve.match(/fs_(\w+)\s*[:：]\s*(.+)/)
        if (resolveMatch) {
          const fsId = `fs_${resolveMatch[1]}`
          const existing = foreshadowings.value.find(f => f.id === fsId && f.status === 'pending')
          if (existing) {
            existing.status = 'resolved'
            existing.resolvedChapter = chapterIndex
            existing.resolvedContent = resolveMatch[2].trim()
          }
        }
      }
    }
    foreshadowings.value.push(...newForeshadowings)
  }

  return bodyContent
}

// ===== 编辑审核 =====
async function callEditorReview(chapterContent: string, chapterIndex: number = 0): Promise<EditorFeedback> {
  logAdversarial('✏️', '编辑', `第${(selectedChapter.value?.index || 0) + 1}章`, auditRound.value + 1, '审核中...')

  const ctx = buildChapterContext(chapterIndex)
  const charStateStr = ctx.characterStatesStr
  const plan = chapters.value[chapterIndex]?.plan
  const targetWords = plan?.target_words || writingSettings.value.targetWords || 3000
  const minWords = Math.max(1800, Math.floor(targetWords * 0.8))
  const maxWords = Math.ceil(targetWords * 1.2)

  // ★ 将正文拆分为带编号的段落
  const paragraphs = chapterContent.split(/\n{2,}/).filter(p => p.trim())
  const numberedContent = paragraphs.map((p, i) => `[P${i + 1}] ${p}`).join('\n\n')

  const prompt = `你是专业网文编辑，审核目标平台为番茄小说。请严格审核以下章节，输出JSON。

【章节内容】（段落已编号）
${numberedContent}

【创作中台画像】
${ctx.projectProfile || '未配置'}

【大纲参考】
${ctx.fullOutline.slice(0, 3000)}

【前文摘要】
${ctx.recentSummaries || '无（第一章）'}

【前章衔接】
${ctx.prevChapterEnd ? '...' + ctx.prevChapterEnd : '无（第一章）'}

【活跃伏笔】
${ctx.activeForeshadowings}

【角色当前设定】
${charStateStr || '无'}

【审核维度】
1. 节奏（太快/太慢/合适）
2. 描写（冗余/平淡/优秀）
3. 对话（生硬/自然/出彩）
4. 信息密度（太少/太多/合适）
5. 整体张力
6. 角色行为一致性（是否OOC）
7. **AI味检测**（最重要，发现即扣大分）：
   - "不是A而是B"对比句式出现几次？每万字超过3次扣10分
   - 段落是否过整齐？网文段落应短促参差(20-80字/段)，如果平均段落>100字扣10分
   - 有无机械过渡词（"首先/其次/最后/综上所述/值得注意的是"）？每处扣3分
   - 有无三连排比（"既…又…还…"）？每处扣5分
   - 对话是否书面腔？网文对话应口语化、可打断、有语气词
   - 心理描写是否空洞（"心中涌起一股XX"）？应改为具体动作+感官
7.5 **剧情推进力**（与AI味检测同等重要，推不动即不合格）：
   - 开篇300字内是否有新信息/冲突/悬念？如果没有，扣15分
   - 每个场景是否推动了剧情（读者获得了什么新东西）？无效场景扣10分
   - 是否有装饰性描写超过2句？每处扣5分
   - 是否有"他/她想起了…"式回忆插入超过3句？每处扣5分
   - 是否有情绪循环（害怕→压制→又害怕）？每处扣10分
   - 本章核心变量是否改变？如果没有明显变化，扣20分
   - 对话是否推动剧情？纯寒暄对话每处扣3分
7.8 **章节衔接检查**（非第一章时检查，与剧情推进力同等重要）：
   - 本章开头是否重复了上一章已写过的情节？（像电视剧重播上集结尾）→ 发现即扣20分
   - 本章开头是否先写了一段环境/心理/感慨才进入剧情？→ 扣10分（应直接承接或用1句锚定）
   - 连续场景时，本章开头是否自然承接上章末尾（动作/对话/悬念），还是突兀跳走？→ 跳走扣15分
   - 场景切换时，是否用1句话锚定了新时空？还是莫名其妙换到了别处？→ 缺锚定扣10分
   - 是否出现"前情回顾"式句子（"之前…"/"刚才…"/"上一章…"/"他回想起…"）？→ 每处扣10分
8. **字数检查**：正文约${chapterContent.length}字。本章目标${targetWords}字，合格范围${minWords}-${maxWords}字。
   - 如果超过${maxWords}字：判断是否为有效内容（剧情推进/冲突/伏笔回收）还是水文（车轱辘话/重复描写/无意义对话）。
   - 如果是有效内容过多且无法压缩：设置suggestSplit=true，表示建议拆分为两章。
   - 如果是水文：在operations中用DELETE删除冗余段落，suggestSplit=false。
   - 如果在合格范围内：正常评分，suggestSplit=false。
   - 如果低于${minWords}字：判断是否信息密度过低，需补充内容，suggestSplit=false。
9. **钩子检查**：章末最后300字是否留下明确的悬念/转折/危机/新信息？如果没有，扣分并要求在operations中INSERT_AFTER补充钩子段落。
10. **爽点检查**：本章是否包含至少一个打脸、装逼、收获、突破、震惊、身份揭露、反杀等爽点？如果没有，扣分。

【输出格式】严格JSON，不要带markdown代码块：
{
  "verdict": "pass" 或 "revise",
  "score": 质量分数(0-100，90+表示优秀，60以下需大幅修改),
  "suggestSplit": true或false（仅当有效内容>5500字且无法压缩时为true，表示建议拆分为两章），
  "criticism": [
    { "point": "问题描述", "suggestion": "改进建议", "rewritten": "润色后原文（可选）" }
  ],
  "operations": [
    { "op": "REVISE", "index": 3, "content": "替换后的新段落内容", "reason": "修改原因" },
    { "op": "INSERT_AFTER", "index": 5, "content": "新增的段落内容", "reason": "插入原因" },
    { "op": "DELETE", "index": 7, "reason": "删除原因" }
  ],
  "praise": "亮点描述（如有）"
}

【operations说明】
- 只列出需要操作的段落，未列出的段落默认KEEP（原样保留）
- REVISE: 替换该段落，content为替换后的完整段落
- INSERT_AFTER: 在该段落后插入新段落，content为新段落完整内容
- DELETE: 删除该段落
- index为段落编号(P1, P2...)对应的数字
- verdict=pass时operations应为空数组`

  const result = await invokeStream('Architect', {
    system: '你是专业网文编辑。审核网文章节，严格以JSON格式输出。不要带markdown代码块标记。\n\n【★★★ 文风审核标准】作者文风来源：《冥渊幽舫》（花影翊柠）。审核时须以此文风为基准：\n· 短句为主，干净利落——长难句直接扣分\n· 场景切换干脆，不用过渡废话\n· 对话简洁不拖泥带水\n· 口语化内心独白、吐槽式描写、自嘲式旁白是文风特色，不应扣分\n· 游戏梗、现代词汇混入西幻是文风特色，不应扣分\n· 感叹号密集（尤其战斗场景）是文风特色，不应扣分\n· 通过行动和对话塑造角色，少用心理描写——空洞心理描写直接扣分\n· 战斗描写动作感强、节奏快，用比喻和游戏梗\n· 世界观通过行动展示，不硬塞设定',
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.5,
    maxTokens: 16384, // ★ 编辑operations含REVISE content时可能很长
  })
  if (result.usage) projectStore.addChapterUsage(result.usage, { index: chapterIndex, title: chapters.value[chapterIndex]?.title || `第${chapterIndex + 1}章` })

  if (!result.success) {
    logAdversarial('✏️', '编辑', `第${(selectedChapter.value?.index || 0) + 1}章`, auditRound.value + 1, `审核失败: ${result.error}，将重试`)
    throw new Error(`编辑审核调用失败: ${result.error}`)
  }

  const cleaned = filterThinkingContent(result.content)
  try {
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0])
      logAdversarial('✏️', '编辑', `第${(selectedChapter.value?.index || 0) + 1}章`, auditRound.value + 1, `${parsed.verdict === 'pass' ? '✅ 通过' : '⚠️ 需修订'}`)
      adversarialLog.value[adversarialLog.value.length - 1].hasActions = true
      adversarialLog.value[adversarialLog.value.length - 1].verdict = parsed.verdict
      return {
        verdict: parsed.verdict || null,
        score: typeof parsed.score === 'number' ? parsed.score : (parsed.verdict === 'pass' ? 90 : 60),
        criticism: parsed.criticism || [],
        praise: parsed.praise || '',
        operations: Array.isArray(parsed.operations) ? parsed.operations : [],
        suggestSplit: parsed.suggestSplit === true
      }
    }
  } catch (e) {}

  logAdversarial('⚠️', '编辑', `第${(selectedChapter.value?.index || 0) + 1}章`, auditRound.value + 1, '编辑反馈JSON解析失败，将重试')
  throw new Error('编辑反馈JSON解析失败')
}

// ===== 监制审核 =====
async function callAuditorReview(chapterContent: string, chapterIndex: number = 0): Promise<AuditorFeedback> {
  logAdversarial('🛡️', '监制', `第${chapterIndex + 1}章`, auditRound.value + 1, '高视角审查中...')

  const ctx = buildChapterContext(chapterIndex)
  const charStateStr = ctx.characterStatesStr
  const plan = chapters.value[chapterIndex]?.plan
  const targetWords = plan?.target_words || writingSettings.value.targetWords || 3000
  const minWords = Math.max(1800, Math.floor(targetWords * 0.8))
  const maxWords = Math.ceil(targetWords * 1.2)

  // ★ 第一章跳过衔接检查（没有上一章）
  const isFirstChapter = chapterIndex === 0
  const continuityCheck = isFirstChapter ? '  "continuityCheck": "不适用（第一章）",' : '  "continuityCheck": "衔接检查结果",'

  const prompt = `你是监制——站在更高视角审查番茄小说网文章节，不是内容编辑。
你的职责是：
1. 流程合规性：章节是否符合大纲走向，是否偏离主线
2. AI互夸检测：是否存在角色互夸、自夸、空洞吹捧等AI生成痕迹
3. 严重过失：是否存在OOC、剧情断裂、逻辑自相矛盾等必须重写的硬伤
4. 逻辑与衔接：角色位置/状态是否与上文矛盾
5. 伏笔处理：已声明伏笔是否被遗忘或处理不当
6. **番茄风格合规性**：快节奏、强情绪、章章有爽点/悬念、主角推进目标、反派欠揍、打脸及时
7. **章节衔接连贯性**（非第一章时必查）：
   - 是否像电视剧一样重复了上一章的情节（"前情回顾"）？这是网文，读者连续阅读
   - 本章开头是否直接承接上章末尾？还是突兀跳走或先写一段暖场？
   - 场景切换时是否有锚定句？

你不负责评价文笔、节奏、描写等具体内容质量——那是编辑的工作。

【创作中台画像】
${ctx.projectProfile || '未配置'}

【字数检查】
本章正文约${chapterContent.length}字，目标${targetWords}字，合格范围${minWords}-${maxWords}字。
- 若超过${maxWords}字：检查是否为有效剧情内容还是水文（车轱辘话/重复/无意义对话）。
  - 有效内容过多 → 设置suggestSplit=true，verdict设为revise
  - 水文 → 在reason中指明冗余位置，verdict设为revise，suggestSplit=false
- 若低于${minWords}字：检查是否信息密度过低，需补充，suggestSplit=false
- 若在合格范围内：正常评审，suggestSplit=false

【钩子检查】
章末最后300字是否留下明确悬念/转折/危机/新信息？若无，verdict设为revise。

【爽点检查】
本章是否包含至少一个打脸、装逼、收获、突破、震惊、身份揭露、反杀等爽点？若无，verdict设为revise。

【大纲参考】
${ctx.fullOutline}

【前文摘要】
${ctx.recentSummaries || '无（第一章）'}

【前章衔接】
${ctx.prevChapterEnd ? '...' + ctx.prevChapterEnd : '无（第一章）'}

【前章因果链】
${ctx.prevStateAfter || '无（第一章）'}

【角色当前状态】
${charStateStr || '无'}

【待审章节】
${chapterContent}

【未回收伏笔】
${foreshadowings.value.filter(f => f.status === 'pending').map(f => `${f.id}: ${f.content}`).join('\n') || '无'}

【输出格式】严格JSON，不要带markdown代码块：
{
  "verdict": "pass" 或 "veto" 或 "revise",
  "logicCheck": "逻辑检查结果",
  "oocCheck": "OOC检查结果",
${continuityCheck}
  "foreshadowingCheck": "伏笔检查结果",
  "aiFlattery": true或false（是否检测到AI互夸/空洞吹捧），
  "severeFault": true或false（是否存在必须重写的严重过失），
  "aiWritingSmell": true或false（是否检测到明显AI写作痕迹：段落过长且整齐、\"不是A而是B\"句式≥3次/万字、机械过渡词、书面腔对话、空洞心理描写），
  "suggestSplit": true或false（仅当有效内容>5500字且无法压缩时为true，表示建议拆分为两章），
  "reason": "综合意见"
}

【verdict说明】
- pass: 流程合规，无严重问题
- veto: 存在严重过失(severeFault=true)或AI互夸(aiFlattery=true)或AI味严重(aiWritingSmell=true)导致内容不可用，必须重写
- revise: 有问题但不至于重写，可配合编辑修订`

  const result = await invokeStream('Auditor_Prime', {
    system: '你是资深监制——站在更高视角审查章节，关注流程合规、AI互夸、严重过失。你不评价具体文笔质量。严格以JSON格式输出。',
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.5,
    maxTokens: 16384, // ★ 监制JSON字段多，留足余量
  })
  if (result.usage) projectStore.addChapterUsage(result.usage, { index: chapterIndex, title: chapters.value[chapterIndex]?.title || `第${chapterIndex + 1}章` })

  if (!result.success) {
    logAdversarial('🛡️', '监制', `第${(selectedChapter.value?.index || 0) + 1}章`, auditRound.value + 1, `审核失败: ${result.error}`)
    return { verdict: null, score: 0, logicCheck: '', oocCheck: '', continuityCheck: '', foreshadowingCheck: '', aiFlattery: false, severeFault: false, aiWritingSmell: false, suggestSplit: false, reason: '' }
  }

  const cleaned = filterThinkingContent(result.content)
  try {
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0])
      logAdversarial('🛡️', '监制', `第${(selectedChapter.value?.index || 0) + 1}章`, auditRound.value + 1, `${parsed.verdict === 'pass' ? '✅ 通过' : parsed.verdict === 'veto' ? '🚫 否决' : '⚠️ 需修订'}`)
      adversarialLog.value[adversarialLog.value.length - 1].hasActions = true
      adversarialLog.value[adversarialLog.value.length - 1].verdict = parsed.verdict
      return {
        verdict: parsed.verdict || null,
        score: 0, // 监制不打分
        logicCheck: parsed.logicCheck || '',
        oocCheck: parsed.oocCheck || '',
        continuityCheck: parsed.continuityCheck || '',
        foreshadowingCheck: parsed.foreshadowingCheck || '',
        aiFlattery: parsed.aiFlattery === true,
        severeFault: parsed.severeFault === true,
        aiWritingSmell: parsed.aiWritingSmell === true,
        suggestSplit: parsed.suggestSplit === true,
        reason: parsed.reason || ''
      }
    }
  } catch (e) {}

  logAdversarial('⚠️', '监制', `第${(selectedChapter.value?.index || 0) + 1}章`, auditRound.value + 1, '监制反馈JSON解析失败，将重试')
  throw new Error('监制反馈JSON解析失败')
}

// ===== ★ 序监（Continuity Guard）——章节通过后检查排序和连贯性 =====
interface ContinuityCheckResult {
  orderCorrect: boolean       // 顺序是否正确
  coherenceScore: number      // 连贯性评分 0-100
  issues: string[]            // 发现的问题
  suggestion: string          // 修正建议（如需要）
  swapWith?: number           // 建议与第N章交换位置
}

async function callContinuityGuard(chapterIndex: number): Promise<ContinuityCheckResult> {
  // 需要至少2章才能检查
  if (chapterIndex < 1 || chapters.value.length < 2) {
    return { orderCorrect: true, coherenceScore: 100, issues: [], suggestion: '' }
  }

  const prevChapter = chapters.value[chapterIndex - 1]
  const currChapter = chapters.value[chapterIndex]
  if (!prevChapter || !currChapter) {
    return { orderCorrect: true, coherenceScore: 100, issues: [], suggestion: '' }
  }

  logAdversarial('🔍', '序监', `第${chapterIndex + 1}章`, null, '正在对照大纲+细纲检查排序与连贯性...')

  // ★ 构建参考上下文：大纲 + 细纲 + 角色设定
  const fullOutline = buildFullOutline()
  const charList = (outlineData.value as any).characters?.map((c: any) => `${c.name}: ${c.description || ''}`).join('\n') || ''
  // 细纲摘要：每章的标题+关键事件
  const planSummary = allChapterPlans.value.filter(p => p).map((p, i) =>
    `第${i + 1}章「${p.title}」: ${p.events?.join('、') || p.summary || '（无细纲）'}`
  ).join('\n')

  // 全部章节标题列表（让序监看清当前排列）
  const chapterList = chapters.value.map((c, i) =>
    `${i + 1}. 「${c.title}」(${c.status}, ${c.content?.length || 0}字)`
  ).join('\n')

  // 前一章末尾500字 + 当前章开头500字
  const prevTail = prevChapter.content.slice(-500)
  const currHead = currChapter.content.slice(0, 500)

  // 前后各多取一章的衔接
  const beforePrev = chapterIndex >= 2 ? chapters.value[chapterIndex - 2]?.content?.slice(-200) || '' : ''
  const afterCurr = chapterIndex < chapters.value.length - 1 ? chapters.value[chapterIndex + 1]?.content?.slice(0, 200) || '' : ''

  const prompt = `你是序监——专门检查章节排序和叙事连贯性。
你拥有完整的大纲、细纲和角色设定作为参照标准，请对照这些材料判断章节顺序是否正确。

====== 【参考：剧本大纲】 ======
${fullOutline.slice(0, 3000)}

====== 【参考：角色设定】 ======
${charList || '（无角色设定）'}

====== 【参考：全文细纲（正确的章节顺序）】 ======
${planSummary || '（无细纲）'}

====== 【当前章节排列】 ======
${chapterList}

====== 【待检查的衔接处】 ======
前前章末尾：${beforePrev || '（无）'}
前一章「${prevChapter.title}」末尾：${prevTail}
--- ↓ 衔接 ↓ ---
当前章「${currChapter.title}」开头：${currHead}
后一章开头：${afterCurr || '（无）'}

====== 【检查要点】 ======
1. 当前章节排列是否与细纲顺序一致？如有偏差，哪几章位置错了？
2. 时间线是否一致（场景、时间、角色位置是否自然延续）？
3. 是否出现"断片"（前章在某事件中间，当前章突然跳到无关场景）？
4. 拆分章节（标题含"上""下"）是否紧邻？同名章节是否应该合并？
5. 对照大纲，是否遗漏了某些情节节点导致章节错位？

【重要】你的判断必须以细纲顺序为基准。如果当前排列与细纲不一致，指出应该怎么调整。

【输出格式】严格JSON，不要markdown代码块：
{
  "orderCorrect": true或false,
  "coherenceScore": 0-100的连贯性分数,
  "issues": ["问题描述1", "问题描述2"],
  "suggestion": "修正建议，如无问题则为空字符串",
  "swapWith": null或章节序号（如果当前章应与某章交换位置）
}`

  try {
    const result = await invokeStream('Architect', {
      system: '你是序监，专门检查章节排序和叙事连贯性。严格以JSON格式输出。',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3,
      maxTokens: 4096,
    })

    if (!result.success) {
      logAdversarial('⚠️', '序监', `第${chapterIndex + 1}章`, null, '排序检查失败，跳过')
      return { orderCorrect: true, coherenceScore: 100, issues: [], suggestion: '' }
    }

    const cleaned = filterThinkingContent(result.content)
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0])
      const checkResult: ContinuityCheckResult = {
        orderCorrect: parsed.orderCorrect !== false,
        coherenceScore: parsed.coherenceScore ?? 100,
        issues: parsed.issues || [],
        suggestion: parsed.suggestion || '',
        swapWith: parsed.swapWith ?? undefined,
      }

      if (checkResult.orderCorrect) {
        logAdversarial('✅', '序监', `第${chapterIndex + 1}章`, null, `排序正确，连贯性${checkResult.coherenceScore}分`)
      } else {
        logAdversarial('🚨', '序监', `第${chapterIndex + 1}章`, null, `排序异常！连贯性${checkResult.coherenceScore}分 | 问题: ${checkResult.issues.join('; ')} | 建议: ${checkResult.suggestion}`)
        // 自动修正：如果建议交换位置，执行交换
        if (checkResult.swapWith && checkResult.swapWith > 0 && checkResult.swapWith <= chapters.value.length) {
          const swapIdx = checkResult.swapWith - 1
          logAdversarial('🔄', '序监', `第${chapterIndex + 1}章`, null, `自动交换: 第${chapterIndex + 1}章 ↔ 第${swapIdx + 1}章`)
          // 交换章节
          const temp = chapters.value[chapterIndex]
          chapters.value[chapterIndex] = chapters.value[swapIdx]
          chapters.value[swapIdx] = temp
          // ★ 同步交换 allChapterPlans
          if (allChapterPlans.value.length > Math.max(chapterIndex, swapIdx)) {
            const tempPlan = allChapterPlans.value[chapterIndex]
            allChapterPlans.value[chapterIndex] = allChapterPlans.value[swapIdx]
            allChapterPlans.value[swapIdx] = tempPlan
          }
          // 重编index
          chapters.value.forEach((c, idx) => c.index = idx)
          await saveState()
        }
      }

      return checkResult
    }
  } catch (e: any) {
    logAdversarial('⚠️', '序监', `第${chapterIndex + 1}章`, null, `排序检查异常: ${e.message}，跳过`)
  }

  return { orderCorrect: true, coherenceScore: 100, issues: [], suggestion: '' }
}

// ===== ★ 手动全量排序检查（一次LLM调用检查所有章节） =====
const isGuardRunning = ref(false)
const guardProgress = ref('')  // ★ 序监进度文本

async function runContinuityGuardAll() {
  if (isGuardRunning.value || chapters.value.length < 2) return
  isGuardRunning.value = true
  guardProgress.value = '准备中...'
  logAdversarial('🔍', '序监', '全量', null, `开始检查全部${chapters.value.length}章排序...`)

  try {
    // ★ 一次LLM调用，把所有章节信息喂给序监
    const fullOutline = buildFullOutline()
    const charList = (outlineData.value as any).characters?.map((c: any) => `${c.name}: ${c.description || ''}`).join('\n') || ''
    const planSummary = allChapterPlans.value.filter(p => p).map((p, i) =>
      `第${i + 1}章「${p.title}」: ${p.events?.join('、') || p.summary || '（无细纲）'}`
    ).join('\n')

    // 构建每章的开头+结尾摘要（关键信息，不需要全文）
    const chapterDigests = chapters.value.map((c, i) => {
      const head = c.content?.slice(0, 300) || '（空）'
      const tail = c.content?.slice(-300) || '（空）'
      return `${i + 1}. 「${c.title}」(${c.status}, ${c.content?.length || 0}字)\n   开头: ${head}\n   结尾: ${tail}`
    }).join('\n\n')

    guardProgress.value = '正在调用AI检查排序...'

    const prompt = `你是序监——专门检查章节排序和叙事连贯性。
你拥有完整的大纲和细纲作为参照标准，请对照这些材料判断所有章节的顺序是否正确。

====== 【参考：剧本大纲（前3000字）】 ======
${fullOutline.slice(0, 3000)}

====== 【参考：角色设定】 ======
${charList || '（无角色设定）'}

====== 【参考：全文细纲（正确的章节顺序）】 ======
${planSummary || '（无细纲）'}

====== 【当前章节排列 + 每章首尾摘要】 ======
${chapterDigests}

====== 【检查要点】 ======
1. 当前章节排列是否与细纲顺序一致？如有偏差，哪几章位置错了？
2. 相邻章节的开头/结尾是否衔接自然？（时间线、场景、角色位置）
3. 是否有"断片"（前章结尾在某事件中间，后章开头突然跳到无关场景）？
4. 拆分章节（标题含"上""下"）是否紧邻？
5. 对照大纲，是否遗漏了某些情节节点导致章节错位？

【输出格式】严格JSON，不要markdown代码块：
{
  "allCorrect": true或false,
  "issues": [{ "chapterIndex": 序号, "problem": "问题描述", "swapWith": null或应交换到的序号 }],
  "summary": "总体评价"
}
只列出有问题的章节，没问题的不要列。chapterIndex从1开始。`

    const result = await invokeStream('Architect', {
      system: '你是序监，专门检查章节排序和叙事连贯性。严格以JSON格式输出。',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3,
      maxTokens: 8192,
    })

    if (!result.success) {
      logAdversarial('⚠️', '序监', '全量', null, '排序检查失败')
      guardProgress.value = ''
      isGuardRunning.value = false
      return
    }

    const cleaned = filterThinkingContent(result.content)
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
    if (!jsonMatch) {
      logAdversarial('⚠️', '序监', '全量', null, '排序检查结果解析失败')
      guardProgress.value = ''
      isGuardRunning.value = false
      return
    }

    const parsed = JSON.parse(jsonMatch[0])
    const issues = parsed.issues || []

    if (parsed.allCorrect !== false || issues.length === 0) {
      logAdversarial('✅', '序监', '全量', null, '全部章节排序正确')
      guardProgress.value = ''
      isGuardRunning.value = false
      return
    }

    // 执行交换
    let swapCount = 0
    for (const issue of issues) {
      if (issue.swapWith && issue.swapWith > 0 && issue.swapWith <= chapters.value.length) {
        const idx = issue.chapterIndex - 1
        const swapIdx = issue.swapWith - 1
        if (idx >= 0 && idx < chapters.value.length && swapIdx >= 0 && swapIdx < chapters.value.length) {
          logAdversarial('🔄', '序监', `第${idx + 1}章`, null, `自动交换: 第${idx + 1}章「${chapters.value[idx].title}」 ↔ 第${swapIdx + 1}章「${chapters.value[swapIdx].title}」 | 原因: ${issue.problem}`)
          const temp = chapters.value[idx]
          chapters.value[idx] = chapters.value[swapIdx]
          chapters.value[swapIdx] = temp
          // ★ 同步交换 allChapterPlans
          if (allChapterPlans.value.length > Math.max(idx, swapIdx)) {
            const tempPlan = allChapterPlans.value[idx]
            allChapterPlans.value[idx] = allChapterPlans.value[swapIdx]
            allChapterPlans.value[swapIdx] = tempPlan
          }
          swapCount++
        }
      } else {
        logAdversarial('🚨', '序监', `第${issue.chapterIndex}章`, null, `问题: ${issue.problem}`)
      }
    }

    // 重编index + 保存
    chapters.value.forEach((c, idx) => c.index = idx)
    await saveState()

    const summary = swapCount > 0 ? `发现${issues.length}处问题，执行${swapCount}次交换` : `发现${issues.length}处问题（无自动交换建议）`
    logAdversarial('🔍', '序监', '全量', null, summary)
  } catch (e: any) {
    logAdversarial('⚠️', '序监', '全量', null, `排序检查异常: ${e.message}`)
  }

  guardProgress.value = ''
  isGuardRunning.value = false
}
async function auditLoop(chapterIndex: number, _depth: number = 0) {
  // ★ 递归深度保护（拆分会递归调用auditLoop审核新章节）
  if (_depth > 3) {
    logAdversarial('⚠️', '系统', `第${chapterIndex + 1}章`, null, 'auditLoop递归深度超限(>3)，强制通过（bypass 审核）')
    const ch = chapters.value[chapterIndex]
    if (ch && ch.status !== 'approved') {
      ch.status = 'approved'
      ch.forcedApproval = { at: new Date().toISOString(), reason: 'auditor-timeout' }
      await saveState()
    }
    return
  }
  const chapter = chapters.value[chapterIndex]
  if (!chapter) return

  // ★ 停止检查
  if (isStopped.value) return

  chapter.status = 'under_review'
  selectChapter(chapter)
  auditRound.value = 0
  const MAX_AUDIT_ROUNDS = 50 // ★ 安全上限，防止无限审核
  let consecutiveNearPass = 0 // ★ 连续85-89分计数（段落级微调无法突破时升级整章重写）

  let interventionTriggered = false  // ★ 防止重复触发人工介入


  while (auditRound.value < MAX_AUDIT_ROUNDS) { // ★ 上限保护
    // ★ 暂停检查
    while (isPaused.value && !isStopped.value) {
      await new Promise(r => setTimeout(r, 500))
    }
    if (isStopped.value) {
      logAdversarial('⏹', '系统', `第${chapterIndex + 1}章`, null, '撰写已停止')
      isChronicling.value = false
      return
    }

    // ★ 单章硬预算检查：超阈值直接跳出审核循环，让用户决定是否上调
    const budgetState = projectStore.chapterBudgetState(chapterIndex)
    if (budgetState === 'hard') {
      const cost = projectStore.chapterCostAt(chapterIndex)
      logAdversarial('💰', '系统', `第${chapterIndex + 1}章`, auditRound.value, `本章已消耗 ${cost?.tokens.toLocaleString() ?? 0} tok / ¥${cost?.cost.toFixed(4) ?? '0'}，触发单章硬预算，暂停等待人工处理`)
      chapter.status = 'needs_review'
      pendingIntervention.value = { chapterIndex, reason: 'chapter-budget-exhausted', editorScore: 0, auditorScore: 0 }
      isChronicling.value = false
      await saveState()
      return
    } else if (budgetState === 'soft' && auditRound.value === 1) {
      const cost = projectStore.chapterCostAt(chapterIndex)
      logAdversarial('⚠️', '系统', `第${chapterIndex + 1}章`, auditRound.value, `接近单章预算上限（当前 ${cost?.tokens.toLocaleString() ?? 0} tok / ¥${cost?.cost.toFixed(4) ?? '0'}），若继续修订可能被硬预算 abort`)
    }

    auditRound.value++

    // 每5轮自动保存（防止中途崩溃丢失进度）
    if (auditRound.value % 5 === 0) {
      await saveState()
    }

    // 每30轮发提醒
    if (auditRound.value % 30 === 0) {
      logAdversarial('⏰', '系统', `第${chapterIndex + 1}章`, auditRound.value, `已审核${auditRound.value}轮，继续自愈...`)
    }

    let editorR: EditorFeedback
    let auditorR: AuditorFeedback

    // ★ 调用失败时重试，不进入修订循环（避免浪费token）
    try {
      // 串行审核（useAgentStream 单例不支持并行）
      editorR = await callEditorReview(chapter.content, chapterIndex)
      auditorR = await callAuditorReview(chapter.content, chapterIndex)
    } catch (e: any) {
      logAdversarial('🔄', '重试', `第${chapterIndex + 1}章`, auditRound.value, `审核调用失败: ${e.message}，3秒后重试...`)
      await new Promise(r => setTimeout(r, 3000))
      continue // 跳过本轮，直接重试审核
    }

    currentEditorFeedback.value = editorR
    currentAuditorFeedback.value = auditorR

    if (!chapter.reviewHistory) chapter.reviewHistory = []
    chapter.reviewHistory.push({
      round: auditRound.value,
      editorVerdict: editorR.verdict || 'revise',
      editorScore: editorR.score || 0,
      editorCriticism: editorR.criticism,
      editorPraise: editorR.praise,
      editorSuggestSplit: editorR.suggestSplit || false,
      auditorVerdict: auditorR.verdict || 'revise',
      auditorAiFlattery: auditorR.aiFlattery || false,
      auditorSevereFault: auditorR.severeFault || false,
      auditorAiWritingSmell: auditorR.aiWritingSmell || false,
      auditorSuggestSplit: auditorR.suggestSplit || false,
      auditorReason: auditorR.reason
    })

    // ★ 新审核逻辑：编辑打分决定通过，监制做高视角否决
    const editorScore = editorR.score || 0
    const editorPass = editorScore >= APPROVAL_SCORE_THRESHOLD  // ★ 分数必须达标，verdict不能绕过阈值
    const auditorVeto = auditorR.verdict === 'veto'
    const auditorSevereFault = auditorR.severeFault === true
    const auditorAiFlattery = auditorR.aiFlattery === true

    logAdversarial('📊', '评分', `第${chapterIndex + 1}章`, auditRound.value, `编辑:${editorScore} 阈值:${APPROVAL_SCORE_THRESHOLD} ${editorPass ? '✅编辑通过' : '❌编辑不通过'} | 监制:${auditorVeto ? '🚫否决' : auditorSevereFault ? '⚠️严重过失' : auditorAiFlattery ? '🤖AI互夸' : '✅无异常'} | 字数:${chapter.content.length}`)

    // ★ 连续近通过检测：85-89分段落级微调无法突破时，升级为整章重写
    if (editorScore >= 85 && editorScore < APPROVAL_SCORE_THRESHOLD && !auditorVeto && !auditorSevereFault) {
      consecutiveNearPass++
      if (consecutiveNearPass >= 3) {
        logAdversarial('🔄', '系统', `第${chapterIndex + 1}章`, auditRound.value, `连续${consecutiveNearPass}轮85-89分，段落微调无法突破，升级整章重写`)
        // 伪造成监制否决，触发整章重写流程
        auditorR.verdict = 'veto'
        auditorR.reason = `连续${consecutiveNearPass}轮编辑给${editorScore}分，段落级修订无法提升至${APPROVAL_SCORE_THRESHOLD}分，需整章重写突破瓶颈`
        consecutiveNearPass = 0 // 重置
      }
    } else if (editorPass) {
      consecutiveNearPass = 0
    } else {
      consecutiveNearPass = 0 // 低于85也重置
    }

    // ★ 字数超标拆分（完善版：字段驱动 + 拆分次数限制 + 独立标题 + 细纲生成 + 质量验证 + 卷边界保护）
    const chapterSplitCount = (chapter as any).splitCount || 0
    const canSplit = chapterSplitCount < 1  // ★ 每章最多拆1次，防止嵌套拆分
    const bothSuggestSplit = (editorR.suggestSplit === true && auditorR.suggestSplit === true)  // ★ 双方都建议才拆（收紧条件）
    if (chapter.content.length > 4000 && canSplit && bothSuggestSplit) {
      // ★ 卷边界保护：检查当前章是否是本卷最后一章
      let isLastChapterOfAct = false
      let cumCh = 0
      for (let a = 0; a < actChapterPlan.value.length; a++) {
        cumCh += actChapterPlan.value[a].chapters
        if (chapterIndex === cumCh - 1) { isLastChapterOfAct = true; break }
        if (chapterIndex < cumCh) { break }
      }
      if (isLastChapterOfAct) {
        logAdversarial('⚠️', '系统', `第${chapterIndex + 1}章`, auditRound.value, `字数超标(${chapter.content.length}字)但本卷最后一章，不拆分，改为修订压缩`)
      } else {
        logAdversarial('✂️', '系统', `第${chapterIndex + 1}章`, auditRound.value, `字数超标(${chapter.content.length}字)，编辑/监制明确建议拆分，执行拆分...`)
        // 调用LLM将当前章拆分为两章（要求独立标题）
        // ★ 构建拆分上下文（前章结尾+下章开头）
        const prevChapter = chapterIndex > 0 ? chapters.value[chapterIndex - 1] : null
        const nextChapter = chapterIndex < chapters.value.length - 1 ? chapters.value[chapterIndex + 1] : null
        const prevEnd = prevChapter?.content ? `\n【前一章「${prevChapter.title}」结尾】\n...${prevChapter.content.slice(-300)}` : ''
        const nextStart = nextChapter?.content ? `\n【后一章「${nextChapter.title}」开头】\n${nextChapter.content.slice(0, 300)}...` : ''

        const splitPrompt = `你是专业网文编辑。以下章节字数过多（${chapter.content.length}字，目标3000-5000字），请将其拆分为两章。

【拆分要求】
1. 找到合适的断点（剧情转折/场景切换/悬念处）
2. 第一章结尾加悬念钩子，且必须能自然衔接前一章（如果提供了前一章结尾）
3. 第二章开头自然承接第一章结尾，且必须能自然衔接后一章（如果提供了后一章开头）
4. 每章2000-3000字，不要水文
5. 保持原有剧情推进，不要删减有效内容
6. ★ 为拆分后的两章各起独立的章节标题（不要用"上/下"，用能体现各自内容的标题）
7. ★★★ 拆分点前后必须连贯：第一章结尾和第二章开头必须像同一章的中间过渡，不能有断层
${prevEnd}${nextStart}

【原文】
${chapter.content}

【输出格式】严格JSON，不要markdown代码块：
{
  "title1": "第一章独立标题",
  "chapter1": "第一章完整正文",
  "title2": "第二章独立标题",
  "chapter2": "第二章完整正文",
  "split_point": "拆分位置描述"
}`
        try {
          const splitResult = await invokeStream('Chronicler', {
            system: '你是专业网文编辑。输出严格JSON。',
            messages: [{ role: 'user', content: splitPrompt }],
            temperature: 0.5,
            maxTokens: 393216,
          })
          if (splitResult.success) {
            const splitCleaned = filterThinkingContent(splitResult.content)
            const splitJson = splitCleaned.match(/\{[\s\S]*\}/)
            if (splitJson) {
              const splitData = JSON.parse(splitJson[0])
              if (splitData.chapter1 && splitData.chapter2) {
                // ★ 质量验证：两章字数都在1500-6000之间
                const ch1Len = splitData.chapter1.length
                const ch2Len = splitData.chapter2.length
                if (ch1Len < 1500 || ch1Len > 6000 || ch2Len < 1500 || ch2Len > 6000) {
                  logAdversarial('⚠️', '系统', `第${chapterIndex + 1}章`, auditRound.value, `拆分结果字数不合理(上${ch1Len}字+下${ch2Len}字)，回退拆分，改为修订压缩`)
                } else {
                  // ★ 使用LLM给的独立标题，不再用"上/下"
                  const origTitle = chapter.plan?.title || chapter.title || `第${chapterIndex + 1}章`
                  const title1 = splitData.title1 || (origTitle + '·前篇')
                  const title2 = splitData.title2 || (origTitle + '·后篇')

                  // 更新当前章为第一章
                  snapshotBefore(chapter, 'split')
                  chapter.content = splitData.chapter1
                  chapter.title = title1
                  if (chapter.plan) chapter.plan.title = title1
                  ;(chapter as any).splitCount = (chapterSplitCount + 1)  // ★ 标记已拆分

                  // ★ 为拆分出的第二章生成完整细纲（调细纲师）
                  let splitPlan: ChapterPlan | null = null
                  try {
                    const outActs = buildFullOutline()
                    const actIdx = (() => {
                      let cumCh2 = 0
                      for (let a = 0; a < actChapterPlan.value.length; a++) {
                        cumCh2 += actChapterPlan.value[a].chapters
                        if (chapterIndex < cumCh2) return a
                      }
                      return 0
                    })()
                    const actSummaryText = actSummaries.value[actIdx] || ''
                    splitPlan = await generateChapterPlanDynamic(actSummaryText, chapterIndex + 1, actIdx, chapterIndex + 1)
                    if (splitPlan) {
                      splitPlan.title = title2  // ★ 强制使用拆分标题
                    }
                  } catch (planErr: any) {
                    logAdversarial('⚠️', '细纲', `第${chapterIndex + 2}章`, null, `拆分章节细纲生成失败: ${planErr.message}，使用简化plan`)
                  }

                  // 兜底：如果细纲师生成失败，手动构造
                  if (!splitPlan) {
                    splitPlan = {
                      title: title2,
                      scenes: [],
                      pace: '中',
                      hook: '',
                      transition_in: `承接「${title1}」`,
                      target_words: 4000,
                      state_before: '',
                      state_after: '',
                      core_change: '',
                      drives_next: '',
                      events: [],
                      mood: '',
                      chars: chapter.plan?.chars || [],
                      actIndex: chapter.plan?.actIndex
                    }
                  }

                  // 在当前章后插入新章节
                  const newChapter: Chapter = {
                    title: title2,
                    content: splitData.chapter2,
                    index: chapterIndex + 1,
                    status: 'draft',
                    summary: '',
                    foreshadowing: [...chapter.foreshadowing],
                    plan: splitPlan,
                    reviewHistory: [],
                  }
                  ;(newChapter as any).splitCount = Math.max(chapterSplitCount + 1, 1)  // ★ 继承父章节拆分次数+1，防级联拆分
                  chapters.value.splice(chapterIndex + 1, 0, newChapter)
                  // 同步 allChapterPlans（确保数组长度足够）
                  while (allChapterPlans.value.length <= chapterIndex) allChapterPlans.value.push({} as ChapterPlan)
                  allChapterPlans.value.splice(chapterIndex + 1, 0, splitPlan)
                  // 对应卷章节数 +1
                  let cumChSplit = 0
                  for (let a = 0; a < actChapterPlan.value.length; a++) {
                    cumChSplit += actChapterPlan.value[a].chapters
                    if (chapterIndex < cumChSplit) { actChapterPlan.value[a].chapters++; break }
                  }
                  // 重编index
                  chapters.value.forEach((c, idx) => c.index = idx)
                  logAdversarial('✅', '系统', `第${chapterIndex + 1}章`, auditRound.value, `拆分成功：「${origTitle}」→「${title1}」+「${title2}」(${ch1Len}字 + ${ch2Len}字)`)
                  await saveState()
                  // ★ 立即审核拆分出的第二章（递归调用auditLoop）
                  await auditLoop(chapterIndex + 1, _depth + 1)
                  // 然后重新审核当前章（第一章）
                  continue
                }
              }
            }
          }
        } catch (splitErr: any) {
          logAdversarial('🔄', '系统', `第${chapterIndex + 1}章`, auditRound.value, `拆分失败: ${splitErr.message}，继续正常修订流程`)
        }
      }
    }
    // ★ 人工介入点：审核轮次过多且分数接近（卡住）
    if (!interventionTriggered && auditRound.value > 3 && editorScore >= 85 && editorScore < APPROVAL_SCORE_THRESHOLD && !auditorVeto && !auditorSevereFault) {
      // 分数差 < 10分，双方都在阈值边缘 → 暂停等待人工选择
      pendingIntervention.value = {
        chapterIndex,
        reason: `审核已进行${auditRound.value}轮，编辑给${editorScore}分，监制无否决但仍未通过，请选择处理方式`,
        editorScore,
        auditorScore: auditorR.score || 0
      }
      interventionTriggered = true
      logAdversarial('⚠️', '人工介入', `第${chapterIndex + 1}章`, auditRound.value, `审核卡住(${editorScore}分)，等待人工选择...`)
      chapter.status = 'needs_review'
      await saveState()
      return
    }

    // ★ 监制否决：严重过失/AI互夸 → 必须重写（整章）
    if (auditorVeto || auditorSevereFault) {
      logAdversarial('🛡️', '监制', `第${chapterIndex + 1}章`, auditRound.value, `否决重写: ${auditorR.reason}`)
      // 整章重写（不走段落级修订）
      const rewritePlan = chapters.value[chapterIndex]?.plan
      const rewriteResult = await invokeStream('Chronicler', {
        system: '你是专业网文作者。根据监制意见整章重写。必须输出完整正文，保持大纲一致性，避免之前的问题。去AI味：短段落(20-80字/段)，禁止"不是A而是B"句式，禁止机械过渡词，口语化对话，感官驱动描写。',
        messages: [{ role: 'user', content: `【大纲参考】\n${buildFullOutline()}\n\n${rewritePlan ? `【章节细纲】\n标题: ${rewritePlan.title}\n节奏: ${rewritePlan.pace}\n目标字数: ${rewritePlan.target_words}\n场景规划: ${rewritePlan.scenes?.map((s: any, si: number) => `\n  场景${si+1}: ${s.location} - ${s.action}`).join('') || '无'}\n\n` : ''}【监制否决理由】\n${auditorR.reason}\n\n【OOC问题】${auditorR.oocCheck}\n【逻辑问题】${auditorR.logicCheck}\n\n请重写完整章节，严格遵循细纲，确保避免上述问题。` }],
        temperature: 0.8,
        maxTokens: 393216, // ★ DeepSeek V4 Pro 384K，拉满
      })
      if (rewriteResult.success) {
        const newContent = filterThinkingContent(rewriteResult.content)
        if (newContent && newContent.trim().length > 200) {
          snapshotBefore(chapter, 'rewrite')
          chapter.content = newContent
          logAdversarial('✍️', '史官', `第${chapterIndex + 1}章`, auditRound.value, `整章重写完成(${newContent.length}字)`)
          await saveState()
        }
      }
      continue // 重写后重新审核
    }

    // ★ AI味检测 → 标记需修订（不直接否决，可段落级修复）
    const auditorAiWritingSmell = auditorR.aiWritingSmell === true
    if (auditorAiWritingSmell) {
      logAdversarial('🤢', '监制', `第${chapterIndex + 1}章`, auditRound.value, '检测到AI写作痕迹：段落过长/对比句式/机械过渡词/书面腔，需去AI味修订')
    }

    // ★ AI互夸检测 → 降分提示，不否决但要求修订
    if (auditorAiFlattery && editorScore >= 80) {
      logAdversarial('🤖', '监制', `第${chapterIndex + 1}章`, auditRound.value, '检测到AI互夸倾向，编辑分虚高，降分处理')
      // 编辑分打8折
      const adjustedScore = Math.round(editorScore * 0.8)
      if (adjustedScore < APPROVAL_SCORE_THRESHOLD) {
        // 降分后不通过，继续修订
        logAdversarial('📊', '评分', `第${chapterIndex + 1}章`, auditRound.value, `AI互夸修正: ${editorScore}→${adjustedScore}，未达阈值`)
      } else {
        // 降分后仍通过
        chapter.status = 'approved'
        logAdversarial('🎉', '系统', `第${chapterIndex + 1}章`, auditRound.value, `编辑:${editorScore}(AI互夸修正${adjustedScore})≥${APPROVAL_SCORE_THRESHOLD}，达标通过！`)
        await extractAndUpdateState(chapterIndex, chapter.content)
        await callContinuityGuard(chapterIndex) // ★ 序监检查
        await saveState()
        scrollBattleLog()
        return
      }
    }

    // ★ 正常通过判定：编辑分够 + 监制无否决
    if (editorPass && !auditorVeto) {
      chapter.status = 'approved'
      const reason = editorR.verdict === 'pass' ? '编辑pass，监制无否决，通过！' : `编辑分${editorScore}≥${APPROVAL_SCORE_THRESHOLD}，监制无否决，达标通过！`
      logAdversarial('🎉', '系统', `第${chapterIndex + 1}章`, auditRound.value, reason)
      await extractAndUpdateState(chapterIndex, chapter.content)
      await callContinuityGuard(chapterIndex) // ★ 序监检查
      await saveState()
      scrollBattleLog()
      return
    }

    // 需要修订 → 段落级修订
    logAdversarial('✍️', '史官', `第${chapterIndex + 1}章`, auditRound.value, '根据反馈修订中...')
    scrollBattleLog()

    // ★ 段落级修订：编辑有操作列表 → 代码拼接；无操作列表 → 退回整章修订
    const paragraphs = chapter.content.split(/\n{2,}/).filter((p: string) => p.trim())
    const hasOps = editorR.operations && editorR.operations.length > 0

    if (hasOps) {
      // ── 段落级操作列表模式 ──
      const ops = editorR.operations
      const reviseOps = ops.filter((o: ParagraphOp) => o.op === 'REVISE')
      const insertOps = ops.filter((o: ParagraphOp) => o.op === 'INSERT_AFTER')
      const deleteOps = ops.filter((o: ParagraphOp) => o.op === 'DELETE')
      const deletedIndexes = new Set(deleteOps.filter((o: ParagraphOp) => o.index - 1 >= 0 && o.index - 1 < paragraphs.length).map((o: ParagraphOp) => o.index - 1))

      logAdversarial('📝', '编辑', `第${chapterIndex + 1}章`, auditRound.value, `段落操作: ${reviseOps.length}改 ${insertOps.length}增 ${deleteOps.length}删`)

      // 对需要 REVISE 的段落，逐段重写
      const reviseMap = new Map<number, string>()
      for (const op of reviseOps) {
        const idx = op.index - 1
        if (idx < 0 || idx >= paragraphs.length) continue

        // 编辑已提供 content → 直接用（省 LLM 调用）
        if (op.content && op.content.trim().length > 20) {
          reviseMap.set(idx, op.content.trim())
          logAdversarial('✏️', '编辑', `P${op.index}`, null, `直接替换: ${op.reason || ''}`)
          continue
        }

        // 否则调 LLM 重写该段落
        logAdversarial('✍️', '史官', `P${op.index}`, null, `重写段落: ${op.reason || ''}`)
        try {
          const ctx = paragraphs.length <= 5
            ? paragraphs.join('\n\n')
            : [...paragraphs.slice(0, 2), '...（省略）...', paragraphs[idx], '...（省略）...', ...paragraphs.slice(-2)].join('\n\n')

          const result = await invokeStream('Chronicler', {
            system: '你是专业网文作者。根据反馈重写指定段落，只输出重写后的段落内容，不要输出其他内容。保持与上下文的衔接。',
            messages: [{
              role: 'user',
              content: `【上下文】\n${ctx}\n\n【需要重写的段落 P${op.index}】\n${paragraphs[idx]}\n\n【修改要求】\n${op.reason || '根据编辑意见改进'}\n\n请输出重写后的完整段落（保持与前后文衔接）：`
            }],
            temperature: 0.6,
            maxTokens: 16384, // ★ 单段可能1000字≈2000 tokens，留余量
          })

          if (result.success) {
            const newPara = filterThinkingContent(result.content).trim()
            if (newPara.length > 20) {
              reviseMap.set(idx, newPara)
            } else {
              logAdversarial('⚠️', '史官', `P${op.index}`, null, `重写内容过短(${newPara.length}字)，保留原段`)
            }
          }
        } catch (e: any) {
          logAdversarial('⚠️', '史官', `P${op.index}`, null, `重写失败: ${e.message}，保留原段`)
        }
      }

      // 对 INSERT_AFTER，生成新段落
      const insertMap = new Map<number, string[]>()
      for (const op of insertOps) {
        const idx = op.index - 1
        if (idx < 0 || idx >= paragraphs.length) continue

        if (op.content && op.content.trim().length > 20) {
          if (!insertMap.has(idx)) insertMap.set(idx, [])
          insertMap.get(idx)!.push(op.content.trim())
          logAdversarial('➕', '编辑', `P${op.index}后`, null, `直接插入: ${op.reason || ''}`)
          continue
        }

        logAdversarial('✍️', '史官', `P${op.index}后`, null, `生成新段落: ${op.reason || ''}`)
        try {
          const before = paragraphs[idx]
          const after = idx + 1 < paragraphs.length ? paragraphs[idx + 1] : ''
          const result = await invokeStream('Chronicler', {
            system: '你是专业网文作者。在指定位置插入新段落，只输出新段落内容，不要输出其他内容。保持与上下文的衔接。',
            messages: [{
              role: 'user',
              content: `【前一段落】\n${before}\n\n${after ? `【后一段落】\n${after}\n\n` : ''}【插入要求】\n${op.reason || ''}\n\n请输出要插入的新段落：`
            }],
            temperature: 0.7,
            maxTokens: 16384, // ★ 插入段落，留余量
          })

          if (result.success) {
            const newPara = filterThinkingContent(result.content).trim()
            if (newPara.length > 10) {
              if (!insertMap.has(idx)) insertMap.set(idx, [])
              insertMap.get(idx)!.push(newPara)
            }
          }
        } catch (e: any) {
          logAdversarial('⚠️', '史官', `P${op.index}后`, null, `生成失败: ${e.message}`)
        }
      }

      // ★ 拼接最终正文
      const finalParagraphs: string[] = []
      for (let i = 0; i < paragraphs.length; i++) {
        if (deletedIndexes.has(i)) {
          logAdversarial('🗑️', '编辑', `P${i + 1}`, null, '已删除')
          continue
        }
        if (reviseMap.has(i)) {
          finalParagraphs.push(reviseMap.get(i)!)
        } else {
          finalParagraphs.push(paragraphs[i])
        }
        if (insertMap.has(i)) {
          insertMap.get(i)!.forEach((p: string) => {
            finalParagraphs.push(p)
            logAdversarial('➕', '史官', `P${i + 1}后`, null, `已插入新段落(${p.length}字)`)
          })
        }
      }

      snapshotBefore(chapter, 'paragraph-revise')
      chapter.content = finalParagraphs.join('\n\n')
      logAdversarial('✅', '系统', `第${chapterIndex + 1}章`, auditRound.value, `段落级修订完成(${chapter.content.length}字)，重新提交审核`)

    } else {
      // ── 无操作列表，退回整章修订（监制单独要求修订时） ──
      let revisePrompt = `请根据以下反馈修订《${chapter.title || '第' + (chapterIndex + 1) + '章'}》正文：\n\n`
      if (editorR.verdict === 'revise' && editorR.criticism.length > 0) {
        revisePrompt += '【编辑批评】\n'
        editorR.criticism.forEach((c: any) => {
          revisePrompt += `· ${c.point}\n  建议：${c.suggestion || ''}`
          if (c.rewritten) revisePrompt += `\n  润色示例：${c.rewritten}`
          revisePrompt += '\n'
        })
      }
      if (auditorR.verdict === 'revise') {
        revisePrompt += '\n【监制意见】\n'
        if (auditorR.logicCheck) revisePrompt += `· 逻辑：${auditorR.logicCheck}\n`
        if (auditorR.oocCheck) revisePrompt += `· OOC：${auditorR.oocCheck}\n`
        if (auditorR.continuityCheck && !auditorR.continuityCheck.includes('不适用')) revisePrompt += `· 衔接：${auditorR.continuityCheck}\n`
        if (auditorR.foreshadowingCheck) revisePrompt += `· 伏笔：${auditorR.foreshadowingCheck}\n`
        if (auditorR.reason) revisePrompt += `· 综合：${auditorR.reason}\n`
      }
      const originalLen = chapter.content.length
      const minLen = Math.max(originalLen * 0.9, 2000)
      revisePrompt += '\n【当前正文】\n' + chapter.content + '\n\n'
      revisePrompt += `【要求】请输出修订后的完整正文（不少于${Math.round(minLen)}字）。\n重要：你必须重写完整正文，而非只改问题部分。保持原文结构和长度，只针对上述批评点做针对性修改。不要省略、缩写或跳过任何原有段落。`

      let revised = false
      let reviseAttempt = 0
      const MAX_REVISE_ATTEMPTS = 10
      while (!revised && reviseAttempt < MAX_REVISE_ATTEMPTS) {
        try {
          const result = await invokeStream('Chronicler', {
            system: '你是专业网文作者。根据编辑和监制的反馈修订章节。重要：你必须输出修订后的完整正文，而非仅修改问题部分。保留原文所有段落和细节，只针对批评点做针对性修改。不要省略、缩写或跳过任何内容。',
            messages: [{ role: 'user', content: revisePrompt }],
            temperature: 0.6,
            maxTokens: 393216, // ★ DeepSeek V4 Pro 384K，拉满
          })
          if (result.success) {
            const newContent = filterThinkingContent(result.content)
            if (newContent.trim().length >= minLen * 0.7) {
              snapshotBefore(chapter, 'chapter-revise')
              chapter.content = newContent
              revised = true
            } else if (newContent.trim().length >= 100) {
              logAdversarial('⚠️', '史官', `第${chapterIndex + 1}章`, auditRound.value, `修订内容${newContent.trim().length}字远短于要求${Math.round(minLen)}字，拒绝接受，重试...`)
            } else {
              logAdversarial('🔄', '重试', `第${chapterIndex + 1}章`, auditRound.value, '修订内容过短，重试...')
            }
          } else {
            logAdversarial('🔄', '重试', `第${chapterIndex + 1}章`, auditRound.value, `修订失败: ${result.error}，重试...`)
          }
        } catch (e: any) {
          logAdversarial('🔄', '重试', `第${chapterIndex + 1}章`, auditRound.value, `修订异常: ${e.message}，重试...`)
        }
        if (!revised) { reviseAttempt++; await new Promise(r => setTimeout(r, 5000)) }
      }
      if (!revised) {
        logAdversarial('⚠️', '系统', `第${chapterIndex + 1}章`, auditRound.value, `${MAX_REVISE_ATTEMPTS}次修订尝试失败，保留当前内容继续审核`)
      }
      logAdversarial('✅', '系统', `第${chapterIndex + 1}章`, auditRound.value, `整章修订完成(${chapter.content.length}字)，重新提交审核`)
    }
    if (selectedChapter.value?.index === chapterIndex) { selectedChapter.value = chapter }
    scrollDraft()
    scrollBattleLog()
    await saveState()
  }

  // ★ 超出审核上限，需人工处理（不是真的通过）
  if (auditRound.value >= MAX_AUDIT_ROUNDS) {
    logAdversarial('⚠️', '系统', `第${chapterIndex + 1}章`, auditRound.value, `已达${MAX_AUDIT_ROUNDS}轮审核上限，标记为需人工处理`)
    chapter.status = 'needs_review' // ★ 不是approved，是needs_review
    await saveState()
    scrollBattleLog()
  }
}

const chapterTitle = ref('')

// ===== ★ 主流程（增加章节计划+状态沉淀） =====
async function startChronicling() {
  if (isChronicling.value) return
  if (!outlineLoaded.value || !outlineData.value.acts || outlineData.value.acts.length === 0) {
    logAdversarial('❌', '系统', '', null, '缺少有效大纲，请先在剧本工厂生成大纲')
    return
  }
  // ★ 人工介入点：显示撰写设置对话框
  showWritingSettings.value = true
  return  // 等待用户在对话框确认
}

// ★ 实际开始撰写（由 confirmWritingSettings 调用）
async function doStartChronicling() {
  isPaused.value = false
  isStopped.value = false
  isChronicling.value = true

  try {
    logAdversarial('📋', '规划', '全书', null, '按卷滚动模式：分析师定卷次 → 细纲师按卷写 → 史官逐章撰写 → 审核 → 下一卷')

    // 断点续连：找第一个未完成章节
    let globalChapterIdx = 0
    for (let j = 0; j < chapters.value.length; j++) {
      if (chapters.value[j].status !== 'approved' || chapters.value[j].content.length === 0) {
        globalChapterIdx = j; break
      }
      if (j === chapters.value.length - 1) globalChapterIdx = chapters.value.length
    }
    if (globalChapterIdx > 0) {
      logAdversarial('🔄', '系统', '', null, `从第${globalChapterIdx + 1}章续连`)
    }
    const stopChapterExclusive = resolveProductionStop(globalChapterIdx)
    logAdversarial('🚦', '生产闸门', '', null, formatProductionGate(stopChapterExclusive))

    // ★ Step 0: 分析师分析每卷章节数（只跑一次）
    if (actChapterPlan.value.length === 0) {
      await analyzeStoryScale()
    } else {
      logAdversarial('📋', '分析师', '规模', null, `复用已有分析结果：${actChapterPlan.value.length}卷`)
    }

    const acts = outlineData.value.acts || []
    const numActs = Math.max(actChapterPlan.value.length, acts.length)
    if (numActs === 0) {
      logAdversarial('❌', '系统', '', null, '无卷次信息，无法生成细纲')
      return
    }

    // ★ 按卷循环
    let reachedProductionGate = false
    for (let actIdx = 0; actIdx < numActs; actIdx++) {
      // 检查覆盖度（可能前几卷已经覆盖完了）
      const coverage = await checkOutlineCoverage()
      if (coverage >= 0.92) {
        logAdversarial('🎊', '系统', '覆盖度', null, `大纲覆盖度${(coverage * 100).toFixed(0)}% ≥ 92%，全书撰写完成！`)
        break
      }

      // 获取本卷章节数
      const actInfo = actChapterPlan.value[actIdx]
      const actChapterCount = actInfo?.chapters || 10
      const actTitle = actInfo?.actTitle || acts[actIdx]?.title || `第${actIdx + 1}卷`

      logAdversarial('🎬', '系统', `第${actIdx + 1}卷`, null, `开始第${actIdx + 1}卷「${actTitle}」— 目标${actChapterCount}章`)

      // ★ 方案C：生成卷级摘要（一次性），后续逐章动态规划
      let actSummaryText = actSummaries.value[actIdx] || ''
      if (!actSummaryText) {
        actSummaryText = await generateActSummary(actIdx)
        actSummaries.value[actIdx] = actSummaryText
        await saveState()
      } else {
        logAdversarial('📋', '细纲师', `第${actIdx + 1}卷`, null, '复用已有卷摘要')
      }

      // ★ 本卷内逐章撰写+审核（逐章动态规划）
      // ★ 用 while 循环代替 for，因为拆分可能增加章节数
      let localIdx = 0
      while (localIdx < actChapterPlan.value[actIdx]?.chapters || 0) {
        if (stopChapterExclusive != null && globalChapterIdx >= stopChapterExclusive) {
          reachedProductionGate = true
          logAdversarial('⏸', '生产闸门', '', null, `已完成到第${globalChapterIdx}章，本批暂停，等待用户查看质量后继续`)
          break
        }
        // ★ 暂停检查
        while (isPaused.value && !isStopped.value) {
          await new Promise(r => setTimeout(r, 500))
        }
        if (isStopped.value) {
          logAdversarial('⏹', '系统', '', null, '撰写已停止')
          isChronicling.value = false
          return
        }
        const i = globalChapterIdx

        // 超出当前章节数 → 动态追加
        if (i >= chapters.value.length) {
          chapters.value.push({
            index: chapters.value.length, title: '', content: '', summary: '',
            status: 'pending', foreshadowing: [], plan: null, reviewHistory: []
          })
        }

        // ★ 跳过已审核通过的章节（拆分后可能已被递归处理）
        if (chapters.value[i].status === 'approved' && chapters.value[i].content.length > 0) {
          globalChapterIdx++
          localIdx++
          continue
        }

        // Step 1: 动态规划本章细纲（基于卷摘要 + 前文实际内容）
        let plan: ChapterPlan | null = null
        if (i < allChapterPlans.value.length && allChapterPlans.value[i]?.title) {
          // 断点续连：已有细纲直接复用
          plan = allChapterPlans.value[i]
          logAdversarial('📋', '细纲', `第${i + 1}章`, null, `复用已有细纲: ${plan.title}`)
        } else {
          // 动态生成本章细纲
          plan = await generateChapterPlanDynamic(actSummaryText, i, actIdx, globalChapterIdx)
          allChapterPlans.value[i] = plan!
        }
        chapters.value[i].plan = plan
        currentChapterPlan.value = plan

        // Step 2: 史官撰写（无限重试直到成功）
        let content = ''
        let writeAttempt = 0
        const MAX_WRITE_ATTEMPTS = 10
        while ((!content || content.trim().length < 100) && writeAttempt < MAX_WRITE_ATTEMPTS) {
          writeAttempt++
          try {
            content = await callChroniclerForChapter(i, plan)
            if (!content || content.trim().length < 100) {
              content = ''
              logAdversarial('🔄', '重试', `第${i + 1}章`, null, `撰写内容过短，第${writeAttempt}次重试...`)
            }
          } catch (e: any) {
            content = ''
            logAdversarial('🔄', '重试', `第${i + 1}章`, null, `撰写异常: ${e.message}，第${writeAttempt}次重试...`)
          }
          if (!content) await new Promise(r => setTimeout(r, 5000))
        }
        if (!content || content.trim().length < 100) {
          logAdversarial('❌', '史官', `第${i + 1}章`, null, `${MAX_WRITE_ATTEMPTS}次撰写全部失败，跳过此章`)
          chapters.value[i].status = 'error'
          chapters.value[i].summary = '[撰写失败]'
          await saveState()
          globalChapterIdx++
          localIdx++
          continue
        }
        snapshotBefore(chapters.value[i], 'batch-regenerate')
        chapters.value[i].content = content
        chapters.value[i].title = sanitizeTitle(plan?.title || '', i) || `第${i + 1}章`
        currentChapterPlan.value = plan
        selectChapter(chapters.value[i])
        scrollDraft()
        await saveState()

        // Step 3: 审核（无限循环直到双pass）
        await auditLoop(i)
        await saveState()

        // Step 4: 状态沉淀
        if (chapters.value[i].status === 'approved') {
          await extractAndUpdateState(i, chapters.value[i].content)
          if (chapterSummaries.value.length > i && !chapters.value[i].summary) {
            chapters.value[i].summary = chapterSummaries.value[i]
          }
          // ★ 每章通过后实时更新覆盖度
          const chapterCoverage = await checkOutlineCoverage()
          outlineCoverage.value = chapterCoverage
          const pct = (chapterCoverage * 100).toFixed(0)
          const progressInfo = plan?.outline_progress != null ? `（细纲师评估${(plan.outline_progress * 100).toFixed(0)}%）` : ''
          logAdversarial('📊', '覆盖度', `第${i + 1}章`, null, `大纲覆盖度${pct}%${progressInfo}`)
          await saveState()
        }

        globalChapterIdx++
        localIdx++
      }
      if (reachedProductionGate) break

      // 本卷完成，检查覆盖度
      const actCoverage = await checkOutlineCoverage()
      outlineCoverage.value = actCoverage
      logAdversarial('📊', '覆盖度', `第${actIdx + 1}卷完成`, null, `大纲覆盖度${(actCoverage * 100).toFixed(0)}%`)
    }

    if (reachedProductionGate) {
      logAdversarial('✅', '系统', '批次', null, `本批完成：共${chapters.value.length}章，可查看正文、导出或继续下一批`)
    } else {
      logAdversarial('🎊', '系统', '全部', null, `共${chapters.value.length}章，撰写+审核完成！`)
    }
    scrollBattleLog()
  } catch (e: any) {
    logAdversarial('❌', '系统', '错误', null, e.message || String(e))
  } finally {
    isChronicling.value = false
  }
}

// ===== ★ 继续撰写（断点续连专用） =====
async function resumeChronicling() {
  if (isChronicling.value) return
  if (writingSettings.value.generationScope === 'pilot') {
    writingSettings.value.generationScope = 'next'
  }

  // 找到第一个需要处理的章节
  let resumeIndex = -1
  for (let i = 0; i < chapters.value.length; i++) {
    const ch = chapters.value[i]
    if (ch.status !== 'approved' || ch.content.length === 0) {
      resumeIndex = i
      break
    }
  }
  if (resumeIndex === -1) {
    // 所有章节已完成，检查覆盖度决定是否追加
    const allApproved = chapters.value.every(c => c.status === 'approved' && c.content.length > 0)
    if (allApproved) {
      const coverage = await checkOutlineCoverage()
      if (coverage >= 0.92) {
        logAdversarial('ℹ️', '系统', '', null, `大纲覆盖度${(coverage * 100).toFixed(0)}%，无需续连`)
        return
      }
      logAdversarial('▶️', '系统', '', null, `大纲覆盖度${(coverage * 100).toFixed(0)}%，继续追加章节`)
      resumeIndex = chapters.value.length // 从下一章开始
    } else {
      logAdversarial('ℹ️', '系统', '', null, '所有章节已完成，无需续连')
      return
    }
  } else {
    logAdversarial('▶️', '系统', '', null, `从第${resumeIndex + 1}章继续撰写`)
  }

  isChronicling.value = true
  const stopChapterExclusive = resolveProductionStop(resumeIndex >= 0 ? resumeIndex : chapters.value.length)
  logAdversarial('🚦', '生产闸门', '', null, formatProductionGate(stopChapterExclusive))

  // ★ P0修复：最大章节数安全上限，防止无界循环
  const MAX_TOTAL_CHAPTERS = 1000

  try {
    let i = resumeIndex >= 0 ? resumeIndex : chapters.value.length

    while (i < MAX_TOTAL_CHAPTERS) {
      if (stopChapterExclusive != null && i >= stopChapterExclusive) {
        logAdversarial('⏸', '生产闸门', '', null, `已完成到第${i}章，本批暂停，等待用户查看质量后继续`)
        break
      }
      // ★ 暂停/停止检查
      if (isStopped.value) break
      while (isPaused.value && !isStopped.value) {
        await new Promise(r => setTimeout(r, 1000))
      }
      if (isStopped.value) break
      // 超出当前章节数 → 动态追加
      if (i >= chapters.value.length) {
        chapters.value.push({
          index: chapters.value.length, title: '', content: '', summary: '',
          status: 'pending', foreshadowing: [], plan: null, reviewHistory: []
        })
        logAdversarial('📝', '系统', '', null, `动态追加第${chapters.value.length}章`)
      }

      const ch = chapters.value[i]
      if (ch.status === 'approved' && ch.content.length > 0) { i++; continue }

      // 有内容但未通过 → 直接入审核
      if (ch.content.length > 0 && ch.status !== 'approved') {
        logAdversarial('🔄', '系统', `第${i + 1}章`, null, '检测到已有内容，进入审核')
        currentChapterPlan.value = ch.plan
        selectChapter(ch)
        await auditLoop(i)
        await saveState()
        if ((ch as any).status === 'approved') {
          await extractAndUpdateState(i, ch.content)
          await saveState()
        }
        i++; continue
      }

      // 无内容 → 方案C动态规划+撰写+审核
      let plan: ChapterPlan | null = null
      if (i < allChapterPlans.value.length && allChapterPlans.value[i]?.title) {
        plan = allChapterPlans.value[i]
        logAdversarial('📋', '细纲', `第${i + 1}章`, null, `复用已有细纲: ${plan.title}`)
      } else {
        let actIdx = 0
        let cumChapters = 0
        for (let a = 0; a < actChapterPlan.value.length; a++) {
          cumChapters += actChapterPlan.value[a].chapters
          if (i < cumChapters) { actIdx = a; break }
          // ★ 如果循环结束仍未 break，说明 i 超出所有卷的章节数 → 归入最后一卷
          if (a === actChapterPlan.value.length - 1) { actIdx = a }
        }
        const actSummary = actSummaries.value[actIdx] || outlineData.value.acts?.[actIdx]?.summary || ''
        plan = await generateChapterPlanDynamic(actSummary, i, actIdx, i)
        allChapterPlans.value[i] = plan!
      }
      ch.plan = plan
      currentChapterPlan.value = plan

      let content = ''
      let writeAttempt = 0
      const MAX_WRITE_ATTEMPTS_B = 10
      while ((!content || content.trim().length < 100) && writeAttempt < MAX_WRITE_ATTEMPTS_B) {
        writeAttempt++
        try {
          content = await callChroniclerForChapter(i, plan)
          if (!content || content.trim().length < 100) { content = ''; logAdversarial('🔄', '重试', `第${i + 1}章`, null, `内容过短，第${writeAttempt}次重试...`) }
        } catch (e: any) {
          content = ''; logAdversarial('🔄', '重试', `第${i + 1}章`, null, `撰写异常: ${e.message}，第${writeAttempt}次重试...`)
        }
        if (!content) await new Promise(r => setTimeout(r, 5000))
      }
      if (!content || content.trim().length < 100) {
        logAdversarial('❌', '史官', `第${i + 1}章`, null, `${MAX_WRITE_ATTEMPTS_B}次撰写全部失败，跳过此章`)
        ch.status = 'error'
        ch.summary = '[撰写失败]'
        await saveState()
        i++
        continue
      }
      snapshotBefore(ch, 'batch-regenerate')
      ch.content = content
      ch.title = plan!.title || ch.title || `第${i + 1}章`

      selectChapter(ch)
      scrollDraft()
      await saveState()

      await auditLoop(i)
      await saveState()

      if (ch.status === 'approved') {
        await extractAndUpdateState(i, ch.content)
        if (chapterSummaries.value.length > i && !ch.summary) {
          ch.summary = chapterSummaries.value[i]
        }
        await saveState()

        // ★ 只有通过的章节才检查覆盖度
        const coverage = await checkOutlineCoverage()
        outlineCoverage.value = coverage
        const pct = (coverage * 100).toFixed(0)
        if (coverage >= 0.92) {
          logAdversarial('🎊', '系统', '覆盖度', null, `大纲覆盖度${pct}% ≥ 92%，全书撰写完成！`)
          break
        }
        logAdversarial('📊', '覆盖度', `第${i + 1}章`, null, `大纲覆盖度${pct}%，继续撰写...`)
      }

      i++
    }

    logAdversarial('🎊', '系统', '', null, '继续撰写完成！')
    scrollBattleLog()
  } catch (e: any) {
    logAdversarial('❌', '系统', '错误', null, e.message || String(e))
  } finally {
    isChronicling.value = false
  }
}

async function rewriteFromChapter() {
  const start = rewriteStartChapter.value - 1
  if (start < 0 || start >= chapters.value.length || isChronicling.value) return

  isChronicling.value = true

  try {
    for (let i = start; i < chapters.value.length; i++) {
      chapters.value[i].status = 'pending'
      chapters.value[i].reviewHistory = []

      // 方案C：动态规划本章细纲
      let plan: ChapterPlan | null = null
      if (i < allChapterPlans.value.length && allChapterPlans.value[i]?.title) {
        plan = allChapterPlans.value[i]
        logAdversarial('📋', '细纲', `第${i + 1}章`, null, `复用已有细纲: ${plan.title}`)
      } else {
        // 确定本章属于哪一卷
        let actIdx = 0
        let cumChapters = 0
        for (let a = 0; a < actChapterPlan.value.length; a++) {
          cumChapters += actChapterPlan.value[a].chapters
          if (i < cumChapters) { actIdx = a; break }
        }
        const actSummary = actSummaries.value[actIdx] || outlineData.value.acts?.[actIdx]?.summary || ''
        plan = await generateChapterPlanDynamic(actSummary, i, actIdx, start)
        allChapterPlans.value[i] = plan!
      }
      chapters.value[i].plan = plan
      currentChapterPlan.value = plan

      // 撰写自动重试
      let content = ''
      let writeAttempt = 0
      const MAX_WRITE_ATTEMPTS_C = 10
      while ((!content || content.trim().length < 100) && writeAttempt < MAX_WRITE_ATTEMPTS_C) {
        writeAttempt++
        try {
          content = await callChroniclerForChapter(i, plan)
          if (!content || content.trim().length < 100) { content = ''; logAdversarial('🔄', '重试', `第${i + 1}章`, null, `内容过短，第${writeAttempt}次重试...`) }
        } catch (e: any) {
          content = ''; logAdversarial('🔄', '重试', `第${i + 1}章`, null, `撰写异常: ${e.message}，第${writeAttempt}次重试...`)
        }
        if (!content) await new Promise(r => setTimeout(r, 5000))
      }
      if (!content || content.trim().length < 100) {
        logAdversarial('❌', '史官', `第${i + 1}章`, null, `${MAX_WRITE_ATTEMPTS_C}次撰写全部失败，跳过此章`)
        chapters.value[i].status = 'error'
        chapters.value[i].summary = '[撰写失败]'
        await saveState()
        i++
        continue
      }
      snapshotBefore(chapters.value[i], 'batch-regenerate')
      chapters.value[i].content = content
      chapters.value[i].title = plan!.title || chapterTitle.value || `第${i + 1}章`

      selectChapter(chapters.value[i])
      scrollDraft()
      await saveState()

      await auditLoop(i)
      await saveState()

      if (chapters.value[i].status === 'approved') {
        await extractAndUpdateState(i, chapters.value[i].content)
        await saveState()
      }
    }

    logAdversarial('🎊', '系统', '批量重写', null, `从第${start + 1}章开始重写完成！`)
    scrollBattleLog()
  } catch (e: any) {
    logAdversarial('❌', '系统', '错误', null, e.message || String(e))
  } finally {
    isChronicling.value = false
  }
}

async function forceApprove(ch: Chapter) {
  // ★ 必须提取状态，否则后续章节上下文断裂
  if (ch.content && ch.content.length > 50) {
    await extractAndUpdateState(ch.index, ch.content)
  }
  ch.status = 'approved'
  ch.forcedApproval = { at: new Date().toISOString(), reason: 'manual' }
  ch.summary = ch.summary || '[人工确认通过]'
  logAdversarial('✅', '系统', `第${ch.index + 1}章`, null, '人工标记通过（强制）')
  callContinuityGuard(ch.index) // ★ 序监检查（不await，不阻塞手动操作）
  saveState()
}

// ===== ★ 导出DOCX / 番茄投稿格式 =====
async function exportToDocx(mode: 'all' | 'single' | 'tomato-docx' | 'tomato-txt' = 'all') {
  const isTomato = mode.startsWith('tomato')
  let targetChapters = chapters.value.filter(c => c.status === 'approved' || c.status === 'draft')
  if (targetChapters.length === 0) {
    logAdversarial('⚠️', '系统', '', null, '没有可导出的章节')
    return
  }

  // 单章模式：弹窗让用户选择导出哪一章
  if (mode === 'single') {
    const chapterList = targetChapters.map((c, i) => `${c.index + 1}. ${c.title} (${c.status})`).join('\n')
    const input = prompt(`输入要导出的章节号（如 3）：\n\n${chapterList}`)
    if (!input) return
    const chNum = parseInt(input)
    if (isNaN(chNum) || chNum < 1 || chNum > chapters.value.length) {
      alert(`无效章节号：${input}`)
      return
    }
    targetChapters = [chapters.value[chNum - 1]]
  }

  logAdversarial('📄', '系统', '', null, `开始导出${targetChapters.length}章...`)

  try {
    const title = outlineData.value.title || projectStore.outline?.title || '未命名'
    const safeTitle = title.replace(/[\\/:*?"<>|]/g, '_').trim() || '未命名'

    // ===== 番茄 TXT 投稿格式 =====
    if (mode === 'tomato-txt') {
      const meta = buildTomatoMeta(targetChapters)
      let txt = `《${meta.title}》\n`
      txt += `作者：${meta.author}\n`
      txt += `状态：${meta.status}（${targetChapters.length}/${meta.targetChaptersTotal}章）\n`
      txt += `总字数：约${meta.wordCount.toLocaleString()}字\n\n`
      txt += `【作品简介】\n${meta.synopsis}\n\n`
      txt += `【标签建议】${meta.tags.join('、')}\n\n`
      txt += `【目录】\n`
      for (const ch of targetChapters) {
        txt += `第${ch.index + 1}章 ${ch.title}\n`
      }
      txt += `\n`
      for (const ch of targetChapters) {
        txt += `\n━━━━━━━━━━━━━━━━━━━━━━\n`
        txt += `第${ch.index + 1}章 ${ch.title}\n`
        txt += `━━━━━━━━━━━━━━━━━━━━━━\n\n`
        const lines = (ch.content || '').split('\n').map(l => l.trim()).filter(Boolean)
        for (const line of lines) {
          if (line.startsWith('#') || line.startsWith('【摘要】')) continue
          txt += line + '\n\n'
        }
      }

      const encoder = new TextEncoder()
      const data = Array.from(encoder.encode(txt))
      const txtFile = `${safeTitle}_番茄投稿_${new Date().toISOString().slice(0, 10)}.txt`
      await writeBinarySharedFile(`${safeTitle}/tomato/${txtFile}`, data)
      const fullPath = `${safeTitle}/tomato/${txtFile}`
      logAdversarial('✅', '系统', '', null, `导出成功：${fullPath}`)
      planGenStatus.value = `📄 已导出到 ${safeTitle}/tomato 文件夹`
      alert(`✅ 导出成功！\n\n文件：${txtFile}\n位置：${fullPath}`)
      return
    }

    // ===== DOCX 模式 =====
    const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, PageBreak } = await import('docx')

    const meta = isTomato ? buildTomatoMeta(targetChapters) : null
    const children: any[] = []

    // 封面页
    if (mode === 'all' || isTomato) {
      const metaForCover = isTomato ? buildTomatoMeta(targetChapters) : null
      children.push(
        new Paragraph({ spacing: { after: 400 }, children: [] }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 200 },
          children: [new TextRun({ text: title, bold: true, size: 56, font: 'Microsoft YaHei' })]
        })
      )
      if (isTomato && metaForCover) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [new TextRun({ text: `作者：${metaForCover.author}`, size: 24, font: 'Microsoft YaHei', color: '666666' })]
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [new TextRun({ text: `状态：${metaForCover.status}（${targetChapters.length}/${metaForCover.targetChaptersTotal}章）`, size: 24, font: 'Microsoft YaHei', color: '666666' })]
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [new TextRun({ text: `总字数：约${metaForCover.wordCount.toLocaleString()}字`, size: 24, font: 'Microsoft YaHei', color: '666666' })]
          })
        )
      } else {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [new TextRun({ text: `共${targetChapters.length}章`, size: 24, font: 'Microsoft YaHei', color: '666666' })]
          })
        )
      }
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 400 },
          children: [new TextRun({ text: `导出时间：${new Date().toLocaleString('zh-CN')}`, size: 20, font: 'Microsoft YaHei', color: '999999' })]
        }),
        new Paragraph({ children: [new PageBreak()] })
      )

      // 番茄投稿：简介 + 标签
      if (isTomato && meta) {
        children.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            spacing: { after: 200 },
            children: [new TextRun({ text: '作品简介', bold: true, size: 32, font: 'Microsoft YaHei' })]
          })
        )
        for (const para of meta.synopsis.split('\n').filter(p => p.trim())) {
          children.push(
            new Paragraph({
              spacing: { after: 160, line: 360 },
              children: [new TextRun({ text: para.trim(), size: 24, font: 'Microsoft YaHei' })]
            })
          )
        }
        children.push(
          new Paragraph({
            spacing: { before: 200, after: 120 },
            children: [new TextRun({ text: '标签建议：' + meta.tags.join('、'), bold: true, size: 24, font: 'Microsoft YaHei', color: 'ef4444' })]
          }),
          new Paragraph({ children: [new PageBreak()] })
        )
      }

      // 目录
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          spacing: { after: 200 },
          children: [new TextRun({ text: '目录', bold: true, size: 32, font: 'Microsoft YaHei' })]
        })
      )
      for (const ch of targetChapters) {
        children.push(
          new Paragraph({
            spacing: { after: 80 },
            children: [new TextRun({ text: `${ch.index + 1}. ${ch.title}`, size: 22, font: 'Microsoft YaHei' })]
          })
        )
      }
      children.push(new Paragraph({ children: [new PageBreak()] }))
    }

    // 正文
    for (const ch of targetChapters) {
      const content = ch.content || ''
      const lines = content.split('\n')

      // 章节标题
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 400, after: 200 },
          children: [new TextRun({ text: ch.title, bold: true, size: 32, font: 'Microsoft YaHei' })]
        })
      )

      // 番茄投稿：章末钩子提示（仅作者参考，不混入正文）
      if (isTomato) {
        const hook = ch.plan?.hook || ''
        if (hook) {
          children.push(
            new Paragraph({
              spacing: { after: 120 },
              children: [new TextRun({ text: `章末钩子：${hook}`, size: 20, font: 'Microsoft YaHei', color: '666666', italics: true })]
            })
          )
        }
      }

      // 正文段落
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed) continue
        if (trimmed.startsWith('#')) continue
        if (trimmed.startsWith('【摘要】')) continue
        if (trimmed === '---' || trimmed === '***') {
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 200, after: 200 },
              children: [new TextRun({ text: '* * *', size: 24, font: 'Microsoft YaHei', color: '999999' })]
            })
          )
          continue
        }
        children.push(
          new Paragraph({
            indent: { firstLine: 480 },
            spacing: { after: 120, line: 360 },
            children: [new TextRun({ text: trimmed, size: 24, font: 'Microsoft YaHei' })]
          })
        )
      }
      children.push(new Paragraph({ children: [new PageBreak()] }))
    }

    const doc = new Document({ sections: [{ properties: {}, children }] })
    const blob = await Packer.toBlob(doc)
    const arrayBuffer = await blob.arrayBuffer()
    const uint8 = new Uint8Array(arrayBuffer)

    let docxFile: string
    if (mode === 'single') {
      const ch = targetChapters[0]
      docxFile = `${safeTitle}_第${ch.index + 1}章_${ch.title.replace(/[\\/:*?"<>|]/g, '_')}.docx`
    } else if (mode === 'tomato-docx') {
      docxFile = `${safeTitle}_番茄投稿_${new Date().toISOString().slice(0, 10)}.docx`
    } else {
      docxFile = `${safeTitle}_${new Date().toISOString().slice(0, 10)}.docx`
    }
    const subDir = mode === 'tomato-docx' ? 'tomato/' : ''
    await writeBinarySharedFile(`${safeTitle}/${subDir}${docxFile}`, Array.from(uint8))
    const fullPath = `D:\\Omni-Factory\\shared_workspace\\${safeTitle}\\${subDir}${docxFile}`
    logAdversarial('✅', '系统', '', null, `导出成功：${fullPath}`)
    planGenStatus.value = `📄 已导出到 ${safeTitle}${subDir ? '/' + subDir.replace('/', '') : ''} 文件夹`
    alert(`✅ 导出成功！\n\n文件：${docxFile}\n位置：${fullPath}`)
  } catch (e: any) {
    logAdversarial('❌', '系统', '', null, '导出失败：' + (e.message || String(e)))
    alert(`❌ 导出失败：${e.message || String(e)}`)
  }
}

function buildTomatoMeta(targetChapters: Chapter[]) {
  const outline = projectStore.outline
  const title = outlineData.value.title || outline?.title || '未命名'
  const premise = outlineData.value.premise || outline?.premise || ''
  const genre = outline?.genre || '都市'
  const themes = outline?.themes || []
  const powerSystem = outline?.power_system || ''
  const targetChaptersTotal = outline?.target_chapters || targetChapters.length
  const tags = [genre, ...themes].filter(Boolean).slice(0, 5)
  const author = projectStore.authorName || '佚名'
  const wordCount = targetChapters.reduce((sum, c) => sum + (c.content?.length || 0), 0)
  const status = targetChapters.length >= targetChaptersTotal ? '已完结' : '连载中'
  const hookPreview = targetChapters
    .slice(0, 5)
    .map(c => `第${c.index + 1}章《${c.title}》`)
    .join('；')
  let synopsis = premise
  if (powerSystem) synopsis += `\n\n金手指/系统：${powerSystem}`
  synopsis += `\n\n精彩看点：${hookPreview}`
  return { title, synopsis, tags, genre, author, wordCount, status, targetChaptersTotal }
}

async function resetPublishing() {
  if (confirm('确定要重置出版工厂吗？所有章节和状态数据将被清空。')) {
    chapters.value = []
    selectedChapter.value = null
    foreshadowings.value = []
    currentEditorFeedback.value = null
    currentAuditorFeedback.value = null
    adversarialLog.value = []
    auditRound.value = 0
    characterStates.value = {}
    plotArcs.value = []
    chapterSummaries.value = []
    currentChapterPlan.value = null
    allChapterPlans.value = []
    outlineCoverage.value = 0
    planAnalysisResult.value = null
    actChapterPlan.value = []
    actSummaries.value = []  // ★ 之前遗漏：卷摘要未清空
    skeletonResults.value = []
    expandProgress.value = []
    planGenStatus.value = ''
    planGenPhase.value = ''
    isChronicling.value = false
    logAdversarial('🔄', '系统', '', null, '出版工厂已重置')
    scrollBattleLog()
    // ★ 重置后必须清空持久化文件，否则 onMounted 会从磁盘恢复旧数据
    try {
      await writeSharedFile('publishing_state.json', '{}')
    } catch (e) {
      // ignore
    }
  }
}

// ===== 持久化（★ 增加状态追踪） =====
async function saveState() {
  try {
    const state: PublishingState = {
      chapters: chapters.value.map(c => ({
        index: c.index, title: c.title, content: c.content,
        summary: c.summary, status: c.status,
        foreshadowing: c.foreshadowing, plan: c.plan,
        splitCount: (c as any).splitCount,
        reviewHistory: c.reviewHistory
      })),
      foreshadowings: foreshadowings.value,
      characterStates: characterStates.value,
      plotArcs: plotArcs.value,
      chapterSummaries: chapterSummaries.value,
      adversarialLog: adversarialLog.value,
      outlineCoverage: outlineCoverage.value,
      lastSavedAt: new Date().toISOString(),
      allChapterPlans: allChapterPlans.value.length > 0 ? allChapterPlans.value : undefined,
      skeletonResults: skeletonResults.value.length > 0 ? skeletonResults.value : undefined,
      planAnalysisResult: planAnalysisResult.value || undefined,
      actChapterPlan: actChapterPlan.value.length > 0 ? actChapterPlan.value : undefined,
      actSummaries: actSummaries.value.length > 0 ? actSummaries.value : undefined,
      outlineDataSnapshot: outlineData.value ? { title: outlineData.value.title || '', premise: outlineData.value.premise || '', acts: outlineData.value.acts || [], rawContent: outlineData.value.rawContent || '' } : undefined
    }
    await writeSharedFile('publishing_state.json', JSON.stringify(state, null, 2))
  } catch (e) {
    logAdversarial('❌', '系统', '', null, '保存状态失败：' + ((e as Error).message || String(e)))
  }
}

// ===== 人工介入函数 =====
function togglePause() {
  isPaused.value = !isPaused.value
  logAdversarial(isPaused.value ? '⏸' : '▶️', '系统', '', null, isPaused.value ? '撰写已暂停' : '撰写已继续')
}

function stopChronicling() {
  isStopped.value = true
  isPaused.value = false
  logAdversarial('⏹', '系统', '', null, '撰写已停止')
}

function handleIntervention(chapterIndex: number, action: 'force' | 'rewrite' | 'edit') {
  const ch = chapters.value[chapterIndex]
  if (!ch) return
  pendingIntervention.value = null
  if (action === 'force') {
    ch.status = 'approved'
    ch.forcedApproval = { at: new Date().toISOString(), reason: 'intervention' }
    logAdversarial('✅', '人工介入', `第${chapterIndex + 1}章`, null, '人工强制通过（bypass 审核）')
    saveState()
  } else if (action === 'rewrite') {
    ch.status = 'pending'
    ch.content = ''
    logAdversarial('🔄', '人工介入', `第${chapterIndex + 1}章`, null, '人工触发重写')
    // 重新调用审核流程
    auditLoop(chapterIndex)
  }
  // edit action handled by openEditModal
}

function openEditModal(chapterIndex: number) {
  const ch = chapters.value[chapterIndex]
  if (!ch) return
  editModalChapterIndex.value = chapterIndex
  editModalContent.value = ch.content
  showEditModal.value = true
  pendingIntervention.value = null
}

// ★ 对抗日志操作按钮处理器
function acceptAudit(entry: AdversarialEntry) {
  // 从 chapterLabel 解析章节索引（如 "第3章" → 2）
  const match = entry.chapterLabel.match(/第(\d+)章/)
  if (!match) { logAdversarial('❌', '系统', '', null, '无法解析章节索引'); return }
  const chapterIndex = parseInt(match[1]) - 1
  const ch = chapters.value[chapterIndex]
  if (!ch) return
  // 强制通过
  ch.status = 'approved'
  ch.forcedApproval = { at: new Date().toISOString(), reason: 'accept-audit' }
  logAdversarial('✅', '人工介入', entry.chapterLabel, null, '人工接受审核结果，强制通过（bypass 审核）')
  saveState()
}

function rejectAudit(entry: AdversarialEntry) {
  const match = entry.chapterLabel.match(/第(\d+)章/)
  if (!match) return
  const chapterIndex = parseInt(match[1]) - 1
  const ch = chapters.value[chapterIndex]
  if (!ch) return
  // 标记为需人工处理，不再自动循环
  ch.status = 'needs_review'
  logAdversarial('⚠️', '人工介入', entry.chapterLabel, null, '人工拒绝修订，标记为需人工处理')
  saveState()
}

function manualEditChapter(entry: AdversarialEntry) {
  const match = entry.chapterLabel.match(/第(\d+)章/)
  if (!match) return
  const chapterIndex = parseInt(match[1]) - 1
  openEditModal(chapterIndex)
}

function confirmEditModal() {
  const ch = chapters.value[editModalChapterIndex.value]
  if (!ch) return
  snapshotBefore(ch, 'manual-edit')
  ch.content = editModalContent.value
  ch.status = 'approved'
  showEditModal.value = false
  logAdversarial('✅', '人工介入', `第${editModalChapterIndex.value + 1}章`, null, '人工修改后通过')
  saveState()
}

function dismissIntervention() {
  pendingIntervention.value = null
}

function confirmWritingSettings() {
  showWritingSettings.value = false
  // ★ 将用户设置应用到所有未撰写的章节细纲
  const newTarget = writingSettings.value.targetWords
  for (const plan of allChapterPlans.value) {
    if (plan) plan.target_words = newTarget
  }
  const scopeLabel = writingSettings.value.generationScope === 'full'
    ? '全书连续'
    : writingSettings.value.generationScope === 'pilot'
      ? `试写${writingSettings.value.batchChapters}章`
      : `下一批${writingSettings.value.batchChapters}章`
  logAdversarial('⚙️', '系统', '', null, `写作设置已更新：目标字数 ${newTarget}字，范围：${scopeLabel}`)
  doStartChronicling()
}

// ===== 初始化 =====
onMounted(async () => {
  await loadOutlineData()
  await loadStudioProjectProfile()
  await loadStudioBible()

  // ★ 加载已保存的出版状态（断点续连）
  try {
    const content = await readSharedFile('publishing_state.json')
    const state: PublishingState = JSON.parse(content)
    if (state.chapters && state.chapters.length > 0) {
      chapters.value = state.chapters
      // 处理 under_review 章节：回退到 pending 以便重新审核
      for (const ch of chapters.value) {
        if (ch.status === 'under_review') {
          ch.status = 'pending'
        }
      }
      const approved = chapters.value.filter(c => c.status === 'approved').length
      const pending = chapters.value.filter(c => c.status === 'pending').length
      logAdversarial('🔄', '系统', '', null, `恢复出版状态：${approved}章已通过，${pending}章待处理`)
    }
    if (state.foreshadowings) foreshadowings.value = state.foreshadowings
    if (state.characterStates) characterStates.value = state.characterStates
    if (state.plotArcs) plotArcs.value = state.plotArcs
    if (state.chapterSummaries) chapterSummaries.value = state.chapterSummaries
    if (state.adversarialLog) adversarialLog.value = state.adversarialLog
    // ★ 恢复全文细纲
    if (state.allChapterPlans && state.allChapterPlans.length > 0) {
      allChapterPlans.value = state.allChapterPlans
      logAdversarial('🔄', '系统', '', null, `恢复全文细纲：${state.allChapterPlans.length}章`)
    }
    // ★ 恢复骨架结果
    if (state.skeletonResults && state.skeletonResults.length > 0) {
      skeletonResults.value = state.skeletonResults
      logAdversarial('🔄', '系统', '', null, `恢复骨架：${state.skeletonResults.length}章`)
    }
    // ★ 恢复分析结果
    if (state.planAnalysisResult) {
      planAnalysisResult.value = state.planAnalysisResult
    }
    // ★ 恢复每卷章节数
    if (state.actChapterPlan && Array.isArray(state.actChapterPlan)) {
      actChapterPlan.value = state.actChapterPlan
      logAdversarial('🔄', '系统', '', null, `恢复卷次计划：${state.actChapterPlan.length}卷`)
    }
    if (state.actSummaries && Array.isArray(state.actSummaries)) {
      actSummaries.value = state.actSummaries
      logAdversarial('🔄', '系统', '', null, `恢复卷摘要：${state.actSummaries.length}卷`)
    }
    // ★ 恢复大纲快照（防止loadOutlineData失败导致大纲丢失）
    if (state.outlineDataSnapshot && state.outlineDataSnapshot.acts && state.outlineDataSnapshot.acts.length > 0) {
      // 如果 loadOutlineData 已成功加载，跳过；否则用快照覆盖
      if (!outlineData.value.acts || outlineData.value.acts.length === 0) {
        outlineData.value = state.outlineDataSnapshot
        outlineLoaded.value = true
        logAdversarial('🔄', '系统', '', null, `从快照恢复大纲：${state.outlineDataSnapshot.acts.length}卷`)
      }
    }
    // ★ 覆盖度计算必须在 planAnalysisResult/actChapterPlan 恢复之后！
    if (typeof state.outlineCoverage === 'number' && state.outlineCoverage > 0) {
      outlineCoverage.value = state.outlineCoverage
    } else {
      // 旧状态无覆盖度数据或为0 → 重新计算（此时所有数据已恢复）
      const approvedCount = chapters.value.filter(c => c.status === 'approved').length
      if (approvedCount > 0) {
        outlineCoverage.value = await checkOutlineCoverage()
        logAdversarial('📊', '系统', '', null, `重算大纲覆盖度：${(outlineCoverage.value * 100).toFixed(0)}%`)
      }
    }
    // ★ 恢复章节时确保 plan 字段存在
    for (const ch of chapters.value) {
      if (!ch.plan) ch.plan = null
    }
  } catch (e) {
    // 无保存状态，首次启动
  }

  // ★ deep-link：从审阅队列 /publishing?chapter=N 跳进来时自动选中
  const route = useRoute()
  const chapterQuery = route.query.chapter
  if (typeof chapterQuery === 'string') {
    const idx = parseInt(chapterQuery, 10)
    const target = chapters.value.find(c => c.index === idx)
    if (target) {
      await nextTick()
      selectChapter(target)
      scrollDraft()
    }
  }
})
</script>

<style scoped>
/* 大纲状态面板 */
.outline-info { padding: 6px 10px; font-size: 12px; overflow-y: auto; max-height: 170px; }
.outline-error { color: #f44336; padding: 4px 8px; background: rgba(244,67,54,0.1); border-radius: 4px; }
.outline-title { font-size: 14px; margin-bottom: 4px; }
.outline-premise { color: var(--text-secondary); margin-bottom: 6px; line-height: 1.4; }
.outline-act { margin-bottom: 6px; padding: 4px 6px; background: var(--bg-secondary); border-radius: 4px; }
.act-header { font-weight: 600; color: var(--accent); }
.act-summary { color: var(--text-secondary); font-size: 11px; margin-top: 2px; line-height: 1.3; }
.publishing-factory { flex: 1; display: flex; flex-direction: column; background: var(--bg); min-height: 0; }

/* 控制台 */
.control-console {
  display: flex; align-items: center; justify-content: space-between;
  padding: 8px 16px; border-bottom: 1px solid var(--border);
  background: var(--bg-secondary); flex-shrink: 0;
}
.console-left { display: flex; gap: 8px; align-items: center; }
.console-right { display: flex; align-items: center; }
.btn-console {
  padding: 6px 12px; border: 1px solid var(--border); border-radius: 6px;
  background: var(--bg); color: var(--text); cursor: pointer; font-size: 13px;
}
.btn-console:hover { background: var(--bg-hover); }
.btn-console:disabled { opacity: 0.4; cursor: not-allowed; }
.btn-console.primary { background: var(--accent); color: white; border-color: var(--accent); }
.btn-console.primary:hover { opacity: 0.9; }
.btn-console.danger { color: #ef4444; border-color: #ef4444; }
.inline-num {
  padding: 2px 4px; border: 1px solid var(--border); border-radius: 4px;
  background: var(--bg-tertiary); color: var(--text); text-align: center;
  font-size: 13px; margin: 0 4px;
}
.console-stat { font-size: 12px; color: var(--text-secondary); }

/* ★ 序监状态显示 */
.guard-status {
  font-size: 12px;
  color: #a855f7;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  animation: guardPulse 1.5s ease-in-out infinite;
}
.guard-spinner {
  display: inline-block;
  animation: guardSpin 1s linear infinite;
}
@keyframes guardSpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes guardPulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

/* ★ 覆盖度进度条（控制台迷你版） */
.coverage-bar-mini { display: flex; align-items: center; gap: 6px; }
.coverage-label { font-size: 11px; color: var(--text-secondary); }
.coverage-track {
  width: 80px; height: 6px; background: var(--border); border-radius: 3px; overflow: hidden;
}
.coverage-fill {
  height: 100%; background: var(--accent); border-radius: 3px; transition: width 0.5s ease;
}
.coverage-fill.done { background: #10b981; }
.coverage-pct { font-size: 11px; font-weight: 600; color: var(--text); }

/* 三栏布局 */
.factory-layout { flex: 1; display: flex; overflow: hidden; min-height: 0; }
.resize-handle {
  width: 4px; cursor: col-resize; background: var(--border);
  flex-shrink: 0; transition: background 0.15s; z-index: 10;
}
.resize-handle:hover, .resize-handle:active { background: var(--accent); }

/* 左栏 */
.left-panel {
  display: flex; flex-direction: column; overflow: hidden; min-width: 0;
  background: var(--bg-tertiary);
}
.sub-panel {
  display: flex; flex-direction: column; min-height: 0;
  position: relative;
}
/* 亚面板拖动分隔条 */
.sub-resize-handle {
  position: absolute; bottom: -4px; left: 0; right: 0;
  height: 10px; cursor: ns-resize; z-index: 10;
  background: transparent; transition: background 0.15s;
  /* Make the draggable area larger for easier grabbing */
  margin: -2px 0;
}
.sub-resize-handle:hover { background: var(--accent); }
.sub-resize-handle.dragging { background: var(--accent); }
.sub-panel + .sub-panel { border-top: 2px solid var(--border); }

/* ★ 进度总览 */
.overview-grid {
  display: grid; grid-template-columns: 1fr 1fr 1fr 1fr;
  gap: 4px; padding: 8px;
}
.overview-item {
  display: flex; flex-direction: column; align-items: center;
  padding: 6px 4px; border-radius: 6px; background: var(--bg);
}
.ov-num { font-size: 16px; font-weight: 700; }
.ov-label { font-size: 10px; color: var(--text-secondary); margin-top: 2px; }
.ov-num.approved-num { color: #10b981; }
.ov-num.pending-num { color: #f59e0b; }
.ov-num.fs-num { color: #8b5cf6; }
.ov-num.coverage-num { color: var(--accent); }
.ov-num.coverage-num.done { color: #10b981; }

/* 中栏 */
.center-panel {
  display: flex; flex-direction: column; overflow: hidden; min-width: 0;
  background: var(--bg-secondary);
}

/* ★ 细纲卡 */
.chapter-plan-card {
  flex-shrink: 0; max-height: 280px; overflow-y: auto;
  padding: 10px 14px; border-bottom: 2px solid var(--border);
  background: rgba(139,92,246,0.04);
}
.plan-header {
  display: flex; align-items: center; gap: 8px; margin-bottom: 8px;
}
.plan-badge {
  font-size: 12px; font-weight: 700; color: #8b5cf6;
  padding: 2px 8px; background: rgba(139,92,246,0.12); border-radius: 4px;
}
.plan-pace {
  font-size: 11px; padding: 2px 6px; border-radius: 3px;
}
.plan-pace.快 { background: rgba(239,68,68,0.12); color: #ef4444; }
.plan-pace.中 { background: rgba(245,158,11,0.12); color: #f59e0b; }
.plan-pace.慢 { background: rgba(16,185,129,0.12); color: #10b981; }
.plan-words { font-size: 11px; color: var(--text-secondary); }
.plan-transition {
  font-size: 11px; color: var(--text-secondary); padding: 4px 0;
  border-bottom: 1px solid var(--border); margin-bottom: 6px;
}
.plan-scenes { display: flex; flex-direction: column; gap: 6px; }
.plan-scene {
  padding: 6px 8px; background: var(--bg); border-radius: 6px;
  border-left: 3px solid #8b5cf6;
}
.scene-header {
  display: flex; align-items: center; gap: 8px; margin-bottom: 4px;
}
.scene-num {
  font-size: 11px; font-weight: 700; color: #8b5cf6;
  padding: 1px 6px; background: rgba(139,92,246,0.1); border-radius: 3px;
}
.scene-location { font-size: 11px; color: var(--text-secondary); }
.scene-detail { font-size: 11px; }
.scene-row {
  display: flex; gap: 4px; padding: 1px 0;
}
.scene-label {
  color: var(--text-secondary); min-width: 40px; flex-shrink: 0;
}
.scene-row.fs-plant { color: #10b981; }
.scene-row.fs-resolve { color: #f59e0b; }
.plan-hook {
  margin-top: 6px; padding: 4px 8px; font-size: 11px;
  background: rgba(245,158,11,0.08); border-radius: 4px; color: #f59e0b;
}

/* ★ 全文细纲总览面板 */
.analysis-result-box {
  margin: 4px 8px; padding: 6px 10px; border-radius: 6px;
  background: rgba(34,197,94,0.08); border: 1px solid rgba(34,197,94,0.2);
}
.analysis-reason {
  font-size: 12px; color: var(--text-secondary); line-height: 1.4;
}
.skeleton-results-box {
  margin: 4px 8px; padding: 6px 10px; border-radius: 6px;
  background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.2);
  max-height: 300px; overflow-y: auto;
}
.skeleton-header {
  font-size: 12px; font-weight: 600; color: var(--text-primary); margin-bottom: 4px;
}
.skeleton-list { display: flex; flex-direction: column; gap: 2px; }
.skeleton-item {
  display: flex; align-items: center; gap: 6px; font-size: 11px; padding: 2px 0;
}
.sk-num { color: var(--text-muted); min-width: 24px; text-align: right; }
.sk-title { flex: 1; color: var(--text-primary); }
.sk-pace { font-size: 10px; padding: 0 4px; border-radius: 3px; }
.sk-pace.快 { background: rgba(239,68,68,0.15); color: #ef4444; }
.sk-pace.中 { background: rgba(59,130,246,0.15); color: #3b82f6; }
.sk-pace.慢 { background: rgba(34,197,94,0.15); color: #22c55e; }
.expand-progress-box {
  margin: 4px 8px; padding: 6px 10px; border-radius: 6px;
  background: rgba(99,102,241,0.08); border: 1px solid rgba(99,102,241,0.2);
}
.expand-header { font-size: 12px; font-weight: 600; color: var(--text-primary); margin-bottom: 4px; }
.expand-act-item { display: flex; align-items: center; gap: 6px; font-size: 11px; padding: 2px 0; }
.expand-status { width: 16px; text-align: center; }
.expand-act-title { flex: 1; color: var(--text-primary); }
.expand-act-count { color: var(--text-secondary); font-size: 10px; }
.expand-total { font-size: 11px; font-weight: 600; color: var(--text-primary); margin-top: 4px; padding-top: 4px; border-top: 1px solid rgba(99,102,241,0.15); }
.plan-stream-preview {
  margin: 4px 8px 8px; border-radius: var(--radius-lg);
  background: var(--bg-tertiary); border: 1px solid var(--border);
  overflow: visible;
}
.plan-stream-header {
  display: flex; align-items: center; gap: 6px;
  padding: 6px 10px; font-size: 11px; color: #3b82f6;
  background: rgba(59,130,246,0.05); border-bottom: 1px solid rgba(59,130,246,0.1);
}
.plan-stream-spinner {
  animation: spin 1s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
.plan-stream-content {
  margin: 0; padding: 8px 10px;
  font-size: 10px; line-height: 1.5; color: var(--text-secondary);
  max-height: 200px; overflow-y: auto;
  white-space: pre-wrap; word-break: break-all;
  font-family: 'Cascadia Code', 'Fira Code', monospace;
}
.debug-toggle-btn {
  margin-left: auto; padding: 2px 8px; font-size: 10px;
  background: rgba(239,68,68,0.1); color: #ef4444; border: 1px solid rgba(239,68,68,0.3);
  border-radius: 4px; cursor: pointer;
}
.debug-toggle-btn:hover { background: rgba(239,68,68,0.2); }
.debug-output-panel {
  margin: 4px 0; padding: 8px; background: rgba(0,0,0,0.2); border-radius: 6px;
  overflow-y: auto; max-height: 80vh;
}
.debug-section { margin-bottom: 8px; }
.debug-section h4 { margin: 0 0 4px; font-size: 11px; position: sticky; top: 0; background: rgba(0,0,0,0.4); padding: 2px 4px; border-radius: 3px; z-index: 1; }
.debug-pre {
  margin: 0; padding: 6px 8px; background: rgba(0,0,0,0.3); border-radius: 4px;
  font-size: 10px; line-height: 1.4; color: #e2e8f0;
  max-height: 60vh; overflow-y: auto; white-space: pre-wrap; word-break: break-all;
  font-family: 'Cascadia Code', 'Fira Code', monospace;
}
.toggle-icon { font-size: 10px; color: var(--text-secondary); }
.full-plan-list {
  overflow-y: auto; display: flex; flex-direction: column; gap: 4px;
  padding: 4px 0; max-height: 40vh;
}
/* Agent 输出可视化 */
.agent-output-list { overflow-y: auto; max-height: 180px; padding: 4px 8px; }
.agent-output-item { margin-bottom: 6px; border-radius: 6px; border: 1px solid var(--border); }
.agent-output-item.success { border-left: 3px solid #10b981; }
.agent-output-item.fail { border-left: 3px solid #ef4444; }
.ao-header { display: flex; align-items: center; gap: 6px; padding: 4px 8px; font-size: 11px; background: var(--bg-secondary); border-radius: 6px 6px 0 0; }
.ao-time { color: var(--text-muted); font-size: 10px; }
.ao-agent { color: var(--accent); font-weight: 600; }
.ao-phase { color: var(--text-secondary); }
.ao-chars { color: var(--text-muted); margin-left: auto; }
.ao-status { font-size: 12px; }
.ao-content { margin: 0; padding: 6px 8px; font-size: 10px; line-height: 1.4; color: #e2e8f0; background: rgba(0,0,0,0.2); border-radius: 0 0 6px 6px; max-height: 100px; overflow-y: auto; white-space: pre-wrap; word-break: break-all; font-family: 'Cascadia Code', 'Fira Code', monospace; }
.full-plan-item {
  padding: 6px 8px; border-radius: 6px; cursor: pointer;
  border-left: 3px solid transparent; transition: all 0.15s;
}
.full-plan-item:hover { background: rgba(139,92,246,0.06); }
.full-plan-item.active {
  background: rgba(139,92,246,0.1); border-left-color: #8b5cf6;
}
.fpi-header {
  display: flex; align-items: center; gap: 6px;
}
.fpi-num {
  font-size: 11px; font-weight: 700; color: #8b5cf6;
  min-width: 20px; text-align: center;
}
.fpi-title {
  font-size: 12px; font-weight: 600; flex: 1; min-width: 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.fpi-pace {
  font-size: 10px; padding: 1px 5px; border-radius: 3px;
}
.fpi-pace.快 { background: rgba(239,68,68,0.12); color: #ef4444; }
.fpi-pace.中 { background: rgba(245,158,11,0.12); color: #f59e0b; }
.fpi-pace.慢 { background: rgba(16,185,129,0.12); color: #10b981; }
.fpi-meta {
  display: flex; gap: 8px; font-size: 10px; color: var(--text-secondary);
  margin-top: 2px; padding-left: 26px;
}
.fpi-hook {
  font-size: 10px; color: #f59e0b; padding-left: 26px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.fpi-scenes {
  display: flex; flex-direction: column; gap: 2px;
  margin-top: 4px; padding-left: 26px;
}
.fpi-scene {
  display: flex; align-items: center; gap: 4px;
  font-size: 10px; color: var(--text-secondary);
}
.fpi-scene-num {
  font-weight: 700; color: #8b5cf6; min-width: 18px;
}
.fpi-scene-loc {
  color: var(--text-secondary); min-width: 50px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.fpi-scene-act {
  flex: 1; min-width: 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.fpi-fs-plant { color: #10b981; font-size: 9px; }
.fpi-fs-resolve { color: #f59e0b; font-size: 9px; }

/* 右栏 */
.right-panel {
  display: flex; flex-direction: column; overflow: hidden; min-width: 0;
  background: var(--bg-tertiary);
}

/* ★ 垂直拖拽分隔条（右栏内部） */
.resize-handle-v {
  height: 4px; cursor: row-resize; background: var(--border);
  flex-shrink: 0; transition: background 0.15s; z-index: 10;
}
.resize-handle-v:hover, .resize-handle-v:active { background: var(--accent); }

/* 角色状态 + 情节线 */
.status-row {
  display: flex; gap: 0; flex-shrink: 0; overflow: hidden;
}
.status-card { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.status-card + .status-card { border-left: 1px solid var(--border); }
.chars-card { background: rgba(59,130,246,0.03); }
.arcs-card { background: rgba(16,185,129,0.03); }
.status-body {
  flex: 1; overflow-y: auto; padding: 6px 10px;
}
.char-tag {
  display: flex; align-items: center; gap: 6px; padding: 3px 0;
  font-size: 11px; flex-wrap: wrap;
}
.char-name { font-weight: 700; color: var(--text); }
.char-loc { color: var(--text-secondary); }
.char-mood {
  font-size: 10px; padding: 1px 4px; border-radius: 3px;
  background: rgba(139,92,246,0.1); color: #8b5cf6;
}
.arc-tag {
  padding: 4px 0; border-bottom: 1px solid var(--border);
  font-size: 11px;
}
.arc-tag:last-child { border-bottom: none; }
.arc-name { font-weight: 700; color: var(--accent); }
.arc-progress { color: var(--text); }
.arc-next { color: var(--text-secondary); font-size: 10px; }

/* Panel header */
.panel-header {
  padding: 8px 12px; border-bottom: 1px solid var(--border);
  display: flex; justify-content: space-between; align-items: center;
  flex-shrink: 0;
}
.panel-header h3 { margin: 0; font-size: 13px; }
.panel-count { font-size: 11px; color: var(--text-secondary); }
.word-count { font-size: 11px; color: var(--text-secondary); }
.streaming-badge {
  font-size: 11px; color: var(--accent); animation: blink 1s infinite;
}

/* 章节列表 */
.chapter-list { flex: 1; overflow-y: auto; padding: 6px; }
.chapter-item {
  padding: 8px 10px; border-radius: 6px; cursor: pointer; margin-bottom: 4px;
  border-left: 3px solid transparent; transition: background 0.15s;
}
.chapter-item:hover { background: var(--bg-hover); }
.chapter-item.active { background: var(--bg); border-left-color: var(--accent); }
.chapter-item.approved { border-left-color: var(--success); }
.chapter-item.under_review { border-left-color: var(--warning); }
.chapter-item.forced { border-left-color: var(--warning); background: color-mix(in srgb, var(--warning) 8%, transparent); }
.ch-forced-tag { font-size: 10px; padding: 0 6px; border: 1px solid var(--warning); color: var(--warning); border-radius: var(--radius); font-family: var(--font-serif); margin-left: 4px; }
.ch-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px; }
.ch-num { font-size: 12px; font-weight: 600; color: var(--text); }
.ch-status { font-size: 12px; }
.ch-status.approved { color: #10b981; }
.ch-status.under_review { color: #f59e0b; }
.ch-status.pending { color: #6b7280; }
.ch-title { font-size: 12px; color: var(--text); margin-bottom: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ch-meta { font-size: 10px; color: var(--text-secondary); display: flex; justify-content: space-between; align-items: center; }
.btn-approve-mini { font-size: 10px; padding: 1px 6px; border-radius: var(--radius); background: transparent; color: var(--success); border: 1px solid var(--success); cursor: pointer; font-family: var(--font-serif); }
.btn-approve-mini:hover { background: color-mix(in srgb, var(--success) 15%, transparent); }
.btn-diff-mini { font-size: 10px; padding: 1px 6px; border-radius: var(--radius); background: transparent; color: var(--accent); border: 1px solid var(--accent); cursor: pointer; font-family: var(--font-serif); margin-left: 4px; }
.btn-diff-mini:hover { background: color-mix(in srgb, var(--accent) 15%, transparent); }
.ch-cost { font-size: 10px; color: var(--text-muted); font-family: var(--font-mono); margin-left: 6px; cursor: help; }
.btn-menu-mini {
  font-size: 12px; padding: 0 8px; margin-left: 4px;
  background: transparent; border: 1px solid var(--border);
  color: var(--text-muted); border-radius: var(--radius);
  cursor: pointer; line-height: 16px;
}
.btn-menu-mini:hover { color: var(--accent); border-color: var(--accent); }
.ch-action-menu {
  margin-top: 6px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px;
  background: var(--bg-tertiary);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
}
.ch-action-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 6px 8px;
  background: transparent;
  border: 1px solid transparent;
  color: var(--text);
  font-family: var(--font-serif);
  font-size: 12px;
  border-radius: var(--radius);
  cursor: pointer;
  text-align: left;
}
.ch-action-btn:hover { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 6%, transparent); }
.ch-action-btn.cancel { color: var(--text-muted); }
.ch-action-btn.cancel:hover { border-color: var(--border); background: transparent; color: var(--text); }
.ch-action-hint { font-size: 10px; color: var(--text-muted); font-family: var(--font-sans); font-weight: normal; }
/* ★ 章节缩略细纲 */
.ch-plan-hint {
  font-size: 10px; color: var(--text-secondary); margin-top: 2px;
  padding: 1px 4px; background: rgba(139,92,246,0.06); border-radius: 2px;
}

/* 伏笔列表 */
.foreshadowing-list { flex: 1; overflow-y: auto; padding: 6px; }
.fs-item {
  padding: 6px 10px; border-radius: 4px; margin-bottom: 4px;
  border-left: 3px solid #8b5cf6; background: var(--bg);
}
.fs-item.resolved { border-left-color: #10b981; opacity: 0.7; }
.fs-header { display: flex; justify-content: space-between; margin-bottom: 2px; }
.fs-id { font-size: 11px; font-weight: 600; color: #8b5cf6; }
.fs-status-tag {
  font-size: 10px; padding: 1px 4px; border-radius: 2px;
}
.fs-status-tag.pending { background: rgba(139,92,246,0.12); color: #8b5cf6; }
.fs-status-tag.resolved { background: rgba(16,185,129,0.12); color: #10b981; }
.fs-content { font-size: 12px; color: var(--text); }
.fs-timeline {
  font-size: 10px; color: var(--text-secondary); margin-top: 2px;
  display: flex; align-items: center; gap: 4px;
}
.fs-place { color: #8b5cf6; }
.fs-arrow { color: var(--text-muted); }
.fs-plan { color: #f59e0b; }
.fs-resolve { color: #10b981; }

/* 史官初稿 */
.draft-content { flex: 1; overflow-y: auto; padding: 16px 20px; }
.novel-text { font-size: 14px; line-height: 2; color: var(--text); }
.novel-text :deep(p) { text-indent: 2em; margin: 0 0 0.5em; }

/* 编辑意见 + 监制裁定 */
.review-row { display: flex; gap: 0; flex-shrink: 0; overflow: hidden; }
.review-card { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.review-card + .review-card { border-left: 1px solid var(--border); }
.editor-card { background: rgba(139,92,246,0.03); }
.auditor-card { background: rgba(239,68,68,0.03); }
.agent-label { font-size: 10px; padding: 2px 6px; border-radius: 3px; font-weight: 600; }
.agent-label.editor { background: rgba(139,92,246,0.15); color: #8b5cf6; }
.agent-label.auditor { background: rgba(239,68,68,0.15); color: #ef4444; }

/* ★ 分数徽章 */
.score-badge {
  font-size: 11px; font-weight: 700; padding: 1px 6px; border-radius: 3px;
}
.score-badge.pass { background: rgba(16,185,129,0.15); color: #10b981; }
.score-badge.fail { background: rgba(239,68,68,0.15); color: #ef4444; }

.review-body { flex: 1; overflow-y: auto; padding: 8px 10px; }
.verdict-tag { text-align: center; padding: 3px; border-radius: 4px; font-size: 11px; font-weight: 600; margin-bottom: 6px; }
.verdict-tag.pass { background: rgba(16,185,129,0.15); color: #10b981; }
.verdict-tag.revise { background: rgba(245,158,11,0.15); color: #f59e0b; }
.verdict-tag.veto { background: rgba(239,68,68,0.15); color: #ef4444; }

.criticism-item { padding: 4px 0; border-bottom: 1px solid var(--border); }
.criticism-item:last-child { border-bottom: none; }
.crit-point { font-size: 11px; color: var(--text); }
.crit-suggestion { font-size: 11px; color: var(--accent); margin-top: 2px; }
.praise { font-size: 11px; color: #f59e0b; margin-top: 4px; }

.auditor-checks { font-size: 11px; }
.check-item { padding: 2px 0; display: flex; gap: 4px; }
.check-label { color: var(--text-secondary); min-width: 30px; flex-shrink: 0; }
.auditor-reason { font-size: 11px; color: var(--text); margin-top: 4px; padding: 4px; background: var(--bg); border-radius: 4px; }

/* ★ AI互夸/严重过失警告 */
.ai-warn {
  font-size: 11px; padding: 3px 8px; border-radius: 4px;
  background: rgba(245,158,11,0.12); color: #f59e0b; margin-top: 4px;
}
.severe-warn {
  font-size: 11px; padding: 3px 8px; border-radius: 4px;
  background: rgba(239,68,68,0.12); color: #ef4444; margin-top: 4px;
}

/* 对抗日志 */
.battle-log-panel { display: flex; flex-direction: column; min-height: 0; }
.battle-log { flex: 1; overflow-y: auto; padding: 6px; }
.timeline-item {
  padding: 6px 8px; border-radius: 4px; margin-bottom: 3px;
  border-left: 3px solid var(--border); background: var(--bg);
  cursor: default; font-size: 11px;
}
.tl-header { display: flex; align-items: center; gap: 4px; margin-bottom: 1px; }
.tl-icon { font-size: 12px; }
.tl-role { font-weight: 600; color: var(--text); font-size: 11px; }
.tl-round { font-size: 10px; color: var(--text-secondary); }
.tl-summary { font-size: 10px; color: var(--text-secondary); }

.empty-hint {
  padding: 12px; text-align: center; color: var(--text-muted);
  font-size: 11px;
}
.empty-hint-sm {
  padding: 6px; text-align: center; color: var(--text-muted);
  font-size: 10px;
}

@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}

/* ★ 人工介入样式 */
.paused-indicator { font-weight: 600; }
.btn-intervene-mini {
  font-size: 10px; padding: 2px 6px; border-radius: 3px;
  border: none; cursor: pointer; margin-left: 4px;
}
.btn-intervene-mini.force { background: rgba(34,197,94,0.15); color: #22c55e; }
.btn-intervene-mini.rewrite { background: rgba(245,158,11,0.15); color: #f59e0b; }
.btn-intervene-mini.edit { background: rgba(59,130,246,0.15); color: #3b82f6; }

.modal-overlay {
  position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 1000;
  display: flex; align-items: center; justify-content: center;
}
.intervention-modal, .edit-modal, .writing-settings-modal {
  background: var(--panel-bg); border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg); width: 480px; max-width: 90vw;
  box-shadow: 0 1px 0 var(--border);
}
.writing-settings-modal { width: 400px; }
.edit-modal { width: 700px; max-height: 90vh; display: flex; flex-direction: column; }
.modal-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 16px; border-bottom: 1px solid var(--border);
}
.modal-header h3 { margin: 0; font-size: 15px; }
.btn-close-modal {
  background: none; border: none; font-size: 16px; cursor: pointer;
  padding: 4px 8px; color: var(--text-secondary);
}
.modal-body { padding: 16px; }
.profile-setting-note {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 16px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: rgba(59,130,246,0.08);
}
.profile-setting-note strong { font-size: 12px; color: var(--text); }
.profile-setting-note span { font-size: 11px; color: var(--text-secondary); line-height: 1.5; }
.modal-footer {
  display: flex; gap: 8px; justify-content: flex-end;
  padding: 12px 16px; border-top: 1px solid var(--border);
}
.intervention-reason { font-size: 13px; color: var(--text); margin: 0 0 12px 0; }
.intervention-scores { display: flex; gap: 12px; margin-bottom: 12px; }
.intervention-tip { font-size: 12px; color: var(--text-secondary); margin: 0 0 8px 0; }
.intervention-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.btn-intervene {
  padding: 8px 16px; border-radius: 4px; border: none; cursor: pointer;
  font-size: 13px; transition: all 0.2s;
}
.btn-intervene.force { background: rgba(34,197,94,0.2); color: #22c55e; border: 1px solid #22c55e; }
.btn-intervene.rewrite { background: rgba(245,158,11,0.2); color: #f59e0b; border: 1px solid #f59e0b; }
.btn-intervene.edit { background: rgba(59,130,246,0.2); color: #3b82f6; border: 1px solid #3b82f6; }
.btn-modal-cancel {
  padding: 8px 16px; border-radius: 4px; border: 1px solid var(--border);
  background: none; cursor: pointer; font-size: 13px; color: var(--text-secondary);
}
.btn-modal-confirm {
  padding: 8px 20px; border-radius: 4px; border: none;
  background: #22c55e; color: white; cursor: pointer; font-size: 13px;
}
.btn-modal-confirm:hover { background: #16a34a; }
.setting-item {
  margin-bottom: 16px; display: flex; align-items: center; gap: 8px;
}
.setting-item label { font-size: 13px; color: var(--text); white-space: nowrap; }
.setting-input {
  padding: 6px 10px; border: 1px solid var(--border); border-radius: 4px;
  background: var(--bg); color: var(--text); font-size: 13px; width: 120px;
}
.setting-select {
  padding: 6px 10px; border: 1px solid var(--border); border-radius: 4px;
  background: var(--bg); color: var(--text); font-size: 13px; width: 140px;
}
.edit-textarea {
  width: 100%; padding: 12px; border: 1px solid var(--border); border-radius: 4px;
  background: var(--bg); color: var(--text); font-size: 13px; resize: vertical;
  font-family: inherit; line-height: 1.6;
}
/* ★ 对抗日志操作按钮 */
.tl-actions {
  display: flex; gap: 6px; margin-top: 6px; flex-wrap: wrap;
}
.btn-action {
  padding: 3px 10px; border: none; border-radius: 4px;
  font-size: 12px; cursor: pointer; font-family: inherit;
  transition: opacity 0.15s;
}
.btn-action:hover { opacity: 0.8; }
.btn-accept { background: #22c55e; color: #fff; }
.btn-reject { background: #ef4444; color: #fff; }
.btn-manual { background: #3b82f6; color: #fff; }
</style>
