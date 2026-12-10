/** How many people the transcript shows: the owner included, counted from the labels diarization left. */
export function diarizedSpeakerCount(segments: Array<{ track: 'me' | 'them'; speaker: string | null }>): number {
  if (!segments.length) return 0
  const labels = new Set(segments.map(segment => segment.speaker).filter((speaker): speaker is string => !!speaker))
  const onMic = segments.some(segment => segment.track === 'me')
  const remote = segments.some(segment => segment.track === 'them')
  const micLabels = new Set(segments.filter(segment => segment.track === 'me' && segment.speaker).map(segment => segment.speaker!))
  // a room: every voice on the mic is numbered, the owner among them; a call: only the other side is numbered
  if (micLabels.size) return Math.max(labels.size, 1)
  // an unlabelled "Them" is still at least one other speaker; "You" is one more on a call
  return Math.max(labels.size, remote ? 1 : 0) + (onMic ? 1 : 0)
}
