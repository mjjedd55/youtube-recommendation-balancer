// Additional diagnostic titles. Written after freezing the model, with no tuning on these cases.
import { createClassifier } from "../src/classifier.ts";
const examples=[
 ["Fortnite","اخر زون مع الشباب بفورتنايت"],
 ["Fortnite","بنيت برج وسط التلتد عشان افوز"],
 ["Minecraft","قضيت مية يوم في عالم البلوكات"],
 ["Minecraft","Surviving hardcore with a single villager"],
 ["Game development","Making my first indie platformer in 48 hours"],
 ["Robotics","كيف خليت الذراع تمسك كوب بدون ما توقعه"],
 ["Electronics","Why every breadboard needs a resistor"],
 ["Space","A telescope at the edge of the solar system"],
 ["Space","وش يصير لو اختفى القمر فجأة"],
 ["History","كيف انهارت الإمبراطورية الرومانية"],
 ["History","من بنى البتراء؟"],
 ["Travel","قطعت أوروبا كلها بالقطار"],
 ["Travel","Backpacking through Japan on $30 a day"],
 ["Nature","What lives at the bottom of the ocean?"],
 ["Cinema","هل يستاهل فلم انترستيلر كل هالمدح"],
 ["Cinema","My favorite director's long takes"],
 ["Psychology","ليه نشتاق للماضي أكثر من الحاضر؟"],
 ["Computers","اختبار أداء 3060 مع معالج قديم"],
 ["Inventions","I built a wind powered machine from scrap"],
 ["Music","عزفت لحن طفولتي على العود"],
 ["Programming","Building an app with Rust and Linux"],
 ["Artificial intelligence","Can neural networks reason?"],
 ["Physics","Why gravity bends light"],
 ["Documentaries","وثائقي عن آخر ساعي بريد في القرية"]
];
for (const active of [true,false]){
 const model=createClassifier('',active);
 const output=examples.map(([truth,title],i)=>{
  const {topic}=model.classify({title,channel:'',id:String(i),source:'test'})
  return {truth,title,topic}
 });
 const misses=output.filter(x=>x.topic!==x.truth)
 console.log(active?'hybrid':'rules',examples.length-misses.length,'/',examples.length)
 console.log(JSON.stringify(misses))
}
