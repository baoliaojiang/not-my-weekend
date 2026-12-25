/* =========================================================
   语音 / CG 资源注册表（为后续制作留位）
   ---------------------------------------------------------
   剧情节点里可以写：
     { t: 'say', who: 'lin', text: '…', voice: 'lin_014' }
     { t: 'cg',  id: 'opening_night' }
   本文件把逻辑 id 映射到真实资源路径。
   资源还没做出来时表里可以留空——引擎查不到就静默跳过，
   不报错、不卡流程。所以现在就可以把 voice/cg 写进节点。

   放置约定：
     语音  assets/voice/<id>.m4a（依次探测 m4a/mp3/ogg/wav）
     CG    assets/cg/<id>.webp
   ========================================================= */

/* 显式映射表：留空时按 <id> 直接拼默认路径。
   将来某个 id 改名 / 换目录，只改这里，不动剧情。 */
export const VOICE_ALIAS = {
  // 'lin_014': 'voice/ch1/lin_014'
};

export const CG_ALIAS = {
  // 'opening_night': 'cg/term1/opening_night'
};

const AUDIO_EXT = ['m4a', 'mp3', 'ogg', 'wav'];

/** 语音候选路径（按优先级），交给 audio 层逐个探测，全失败就静默略过 */
export function voiceCandidates(id) {
  if (!id) return [];
  const base = VOICE_ALIAS[id] || `voice/${id}`;
  return AUDIO_EXT.map(ext => `assets/${base}.${ext}`);
}

/** CG 路径（webp，找不到由 stage 层兜底为普通 bg） */
export function cgSrc(id) {
  if (!id) return null;
  const base = CG_ALIAS[id] || `cg/${id}`;
  return `assets/${base}.webp`;
}

/** 节点是否声明了语音 / CG */
export function nodeVoice(node) { return node && (node.voice || null); }
export function nodeCG(node) { return node && (node.cg || null); }
