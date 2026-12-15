import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const raw = name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')

test('R80 CSS Design System: tokens converged (font-size <= 10, border-radius <= 7, @media <= 30) and true 3-col Grid', () => {
 const files = ['folio.css', 'details.css', 'sheets.css', 'pearl.css']
 const all = files.map(raw).join('\n')
 const mq = (all.match(/@media\b/g) || []).length
 const fsizes = new Set((all.match(/font-size\s*:\s*[^;}\n]+/g) || []).map(x => x.replace(/font-size\s*:\s*/, '').replace(/!important/, '').trim()))
 const radii = new Set((all.match(/border-radius\s*:\s*[^;}\n]+/g) || []).map(x => x.replace(/border-radius\s*:\s*/, '').trim()))

 assert.ok(mq <= 30, `expected @media <= 30, got ${mq}`)
 assert.ok(fsizes.size <= 10, `expected unique font-size <= 10, got ${fsizes.size}: ${[...fsizes].join(', ')}`)
 assert.ok(radii.size <= 7, `expected unique border-radius <= 7, got ${radii.size}: ${[...radii].join(', ')}`)

 const html = raw('page.html')
 const pearl = raw('pearl.css')
 // #taskCollab sits inside #board as the 3rd CSS Grid column (no padding-right hack)
 const boardSlice = html.slice(html.indexOf('<div id="board">'), html.indexOf('<div id="nil">'))
 assert.match(boardSlice, /id="taskCollab"/)
 assert.match(html, /id="actionBanner"/)
 assert.match(pearl, /body\.collab-open #board\{grid-template-columns:var\(--rail\) minmax\(560px,1fr\) var\(--collab\)\}/)
})

test('R80 3A + User Baselines: merged dual-scope panel preserves click-to-send quick prompts and Liquid Glass action send', () => {
 const collab = raw('collab-ui.js')
 const views = raw('views.js')
 const interaction = raw('interaction.js')
 const photos = raw('photos.js')

 // 3A: dual scope tabs in unified panel
 assert.match(collab, /const GLOBAL_TASK=/)
 assert.match(collab, /collab-scope-tabs/)
 assert.match(collab, /button\('collabScope',/)
 assert.match(interaction, /openCollab\(true,'global'\)/)

 // User baseline 1: quick prompts remain one-click send
 assert.match(collab, /setPrompt:\(idx\)=>\{[\s\S]*return send\(t\.id,item\[1\],'ask'\)/)
 // User baseline 2: Liquid Glass action button preserved
 assert.match(collab, /class="action-send"[\s\S]*data-lens="action"/)

 // B1/B2/B3/B4: collapsible watch drawer, input-bar memo toggle, unread badge, grabber swipe-down
 assert.match(collab, /button\('collabTogglePolicy',/)
 assert.match(collab, /button\('collabToggleMemo',/)
 assert.match(collab, /function unreadFor\(/)
 assert.match(collab, /class="collab-grabber"/)

 // F1/F2/F3/F4: live wake bar, sessionStorage draft + photo persistence, pinch-zoom lightbox, decision banner
 assert.match(collab, /data-wake-bar/)
 assert.match(collab, /ke-draft-v1:/)
 assert.match(photos, /ke-photo-v1:/)
 assert.match(photos, /pv-zoom-in/)
 assert.match(views, /function renderActionBanner\(/)
 assert.match(interaction, /ke-v1-live-cache/)
 assert.match(interaction, /preferredDarkTheme/)
 // C1: renamed personal disposition to 我已处理
 assert.doesNotMatch(interaction, /<b>搞定<\/b>/)
 assert.match(interaction, /<b>我已处理<\/b>/)
})
