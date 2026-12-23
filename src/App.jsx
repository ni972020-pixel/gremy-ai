import { useEffect, useState } from "react";
import { createUserWithEmailAndPassword, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { addDoc, collection, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { auth, db, firebaseReady } from "./firebase";

const greeting = { role: "assistant", content: "Привет. Я Gremy — универсальный AI-ассистент. Чем займёмся?" };

export default function App() {
  const [user,setUser] = useState(null), [mode,setMode] = useState("login");
  const [email,setEmail] = useState(""), [password,setPassword] = useState(""), [error,setError] = useState("");
  const [chats,setChats] = useState([]), [active,setActive] = useState(null), [messages,setMessages] = useState([greeting]);
  const [prompt,setPrompt] = useState(""), [busy,setBusy] = useState(false), [notice,setNotice] = useState("");

  useEffect(() => auth ? onAuthStateChanged(auth,setUser) : undefined, []);
  useEffect(() => {
    if (!user || !db) { setChats([]); return; }
    return onSnapshot(query(collection(db,"users",user.uid,"chats"),orderBy("updatedAt","desc")), s => {
      const rows=s.docs.map(d=>({id:d.id,...d.data()})); setChats(rows);
      if (!active && rows[0]) setActive(rows[0].id);
    }, () => setNotice("Не удалось загрузить историю."));
  }, [user]);
  useEffect(() => {
    if (!user || !db || !active) { setMessages([greeting]); return; }
    return onSnapshot(query(collection(db,"users",user.uid,"chats",active,"messages"),orderBy("createdAt","asc")),s=>{
      const rows=s.docs.map(d=>d.data()); setMessages(rows.length?rows:[greeting]);
    },()=>setNotice("Не удалось открыть чат."));
  }, [user,active]);

  async function submitAuth(e) {
    e.preventDefault(); setError("");
    try {
      if (!firebaseReady) throw new Error("Firebase ещё не настроен в переменных окружения.");
      if (mode==="register") await createUserWithEmailAndPassword(auth,email,password);
      else await signInWithEmailAndPassword(auth,email,password);
    } catch(e) { setError(e.message || "Ошибка авторизации."); }
  }

  async function send(e) {
    e?.preventDefault(); const text=prompt.trim(); if(!text||busy)return;
    setPrompt(""); setBusy(true); setNotice("");
    const userMsg={role:"user",content:text};
    const history=[...messages.filter(m=>m!==greeting),userMsg];
    setMessages(history);
    try {
      let chatId=active;
      if(user&&db&&!chatId){
        const created=await addDoc(collection(db,"users",user.uid,"chats"),{title:text.slice(0,55),createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
        chatId=created.id; setActive(chatId);
      }
      if(user&&db&&chatId) await addDoc(collection(db,"users",user.uid,"chats",chatId,"messages"),{...userMsg,createdAt:serverTimestamp()});
      const idToken = user ? await user.getIdToken() : null;
      const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json",...(idToken?{Authorization:"Bearer "+idToken}:{})},body:JSON.stringify({messages:history.slice(-20).map(({role,content})=>({role,content}))})});
      const data=await response.json(); if(!response.ok)throw new Error(data.error||"AI-сервис недоступен.");
      const answer={role:"assistant",content:data.reply}; setMessages(old=>[...old,answer]);
      if(user&&db&&chatId){
        await addDoc(collection(db,"users",user.uid,"chats",chatId,"messages"),{...answer,createdAt:serverTimestamp()});
        await updateDoc(doc(db,"users",user.uid,"chats",chatId),{updatedAt:serverTimestamp()});
      }
    } catch(err) {
      setNotice(err.message||"Не удалось выполнить запрос.");
      setMessages(old=>[...old,{role:"assistant",content:"Не удалось получить ответ. Проверьте настройки AI-сервера."}]);
    } finally { setBusy(false); }
  }

  if(!user) return <main className="auth"><section className="authbox"><Brand/><p className="eyebrow">ВАШЕ AI-ПРОСТРАНСТВО</p><h1>{mode==="register"?"Создать аккаунт":"С возвращением"}</h1><p className="muted">Войдите, чтобы сохранять историю диалогов.</p>
    {!firebaseReady&&<div className="notice">Добавьте Firebase-переменные VITE_FIREBASE_* в настройки проекта.</div>}
    <form onSubmit={submitAuth}><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Пароль<input type="password" minLength="6" value={password} onChange={e=>setPassword(e.target.value)} required/></label>{error&&<p className="error">{error}</p>}<button className="primary" disabled={!firebaseReady}>{mode==="register"?"Зарегистрироваться":"Войти"}</button></form>
    <button className="link" onClick={()=>setMode(mode==="register"?"login":"register")}>{mode==="register"?"Уже есть аккаунт? Войти":"Создать аккаунт"}</button>
  </section></main>;

  return <div className="app"><aside className="sidebar"><Brand/><button className="new" onClick={()=>{setActive(null);setMessages([greeting]);}}>＋ Новый чат</button><div className="eyebrow">ИСТОРИЯ</div><div className="history">{chats.map(c=><button className={active===c.id?"chat active":"chat"} key={c.id} onClick={()=>setActive(c.id)}>{c.title||"Новый чат"}</button>)}</div><div className="profile"><span className="avatar">{(user.email||"G")[0].toUpperCase()}</span><span>{user.email}</span><button className="link" onClick={()=>signOut(auth)}>Выйти</button></div></aside>
    <main className="main"><header>{chats.find(c=>c.id===active)?.title||"Новый чат"}<span>GREMY AI</span></header><section className="messages">{messages.map((m,i)=><article className={"message "+m.role} key={i}><small>{m.role==="user"?"ВЫ":"GREMY"}</small><p>{m.content}</p></article>)}{busy&&<p className="muted">Gremy думает…</p>}{notice&&<div className="notice">{notice}</div>}</section>
      <form className="composer" onSubmit={send}><textarea rows="2" value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="Спросите Gremy о чём угодно…" onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send();}}}/><div><small>Enter — отправить · Shift + Enter — новая строка</small><button disabled={busy||!prompt.trim()}>↑</button></div></form><footer>Gremy может ошибаться. Проверяйте важную информацию.</footer></main>
  </div>;
}
function Brand(){return <div className="brand"><b>G</b> Gremy</div>}