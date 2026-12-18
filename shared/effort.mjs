// Interactive efforts only. Long-running "persistent" tasks are a different mode.
export const levels=Object.freeze({
 low:'Nhẹ',medium:'Vừa',high:'Cao',xhigh:'Chuyên sâu',max:'Max',ultra:'Ultra'
})
export const knownEffort=e=>typeof e==='string'&&Object.hasOwn(levels,e)
export const effortLabel=e=>knownEffort(e)?levels[e]:e==='auto'?'Tự động':''
export function preference(models,member){
 const selected=member.preferred_model
 const model=models.find(m=>m.id===selected)
 // Existing accounts continue using Codex's suggested level for their model.
 const effort=member.preferred_effort??model?.defaultEffort??'auto'
 return {selected,effort}
}
