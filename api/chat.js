export default async function handler(req,res){
  if(req.method!=="POST"){res.setHeader("Allow","POST");return res.status(405).json({error:"Method not allowed"});}
  const key=process.env.AI_API_KEY, base=(process.env.AI_BASE_URL||"https://api.openai.com/v1").replace(/\/$/,""), model=process.env.AI_MODEL;
  if(!key||!model)return res.status(503).json({error:"AI-сервис ещё не настроен на сервере."});
  const incoming=Array.isArray(req.body?.messages)?req.body.messages:[];
  const messages=incoming.filter(m=>["user","assistant"].includes(m?.role)&&typeof m?.content==="string").slice(-20).map(m=>({role:m.role,content:m.content.slice(0,12000)}));
  if(!messages.length||messages[messages.length-1].role!=="user")return res.status(400).json({error:"Добавьте сообщение для Gremy."});
  try{
    const upstream=await fetch(base+"/chat/completions",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({model,temperature:.7,messages:[{role:"system",content:"Ты Gremy — полезный, точный универсальный AI-ассистент. Отвечай на языке пользователя. Если не уверен, скажи об этом."},...messages]})});
    const data=await upstream.json().catch(()=>({}));
    if(!upstream.ok){console.error("AI provider error",upstream.status);return res.status(502).json({error:"AI-провайдер не смог обработать запрос. Проверьте настройки."});}
    const reply=data?.choices?.[0]?.message?.content;
    if(typeof reply!=="string"||!reply.trim())return res.status(502).json({error:"AI вернул пустой ответ."});
    return res.status(200).json({reply});
  }catch(e){console.error("AI request failed",e);return res.status(502).json({error:"Не удалось связаться с AI-провайдером."});}
}