// Generation is limited to this list on the server. Historical WAVs predate
// the model field, so missing metadata is V1 only when reading a saved entry.
export const defaultVoice='kim-my-review-v4'
export const previousVoice='kim-my-review-v3'
export const legacyVoice='kim-my-v1'
const profiles=new Map([
 [defaultVoice,'Review V4'],
 [previousVoice,'Review V3'],
 ['kim-my-review-v2','Review V2']
])
export const voiceModels=Object.freeze([...profiles.keys()])
export const archivedVoice=model=>model==null||model===legacyVoice
export const reuseVoice=model=>archivedVoice(model)?defaultVoice:model
export const voiceLabel=model=>isClone(model)?'Giọng cá nhân':archivedVoice(model)?'V1 · Bản lưu':profiles.get(model)??'Không rõ phiên bản'

export const isClone=m=>typeof m==='string'&&/^clone:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(m)
