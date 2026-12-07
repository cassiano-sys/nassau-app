import { useState, useEffect } from 'react'
import { COURSES, SINDICATO_DEFAULT_PCT } from '../lib/golf'
import { supabase } from '../lib/supabase'
import { listFriends, myNickname } from '../lib/friends'

const FORMATS = [
  { id: 'nassau',     label: 'Nassau',     icon: '⚔️', desc: 'Front 9 / Back 9 / Total com press automático' },
  { id: 'matchplay',  label: 'Match Play', icon: '🥊', desc: 'Igual ao Nassau, mas sem press — placar corrido simples' },
  { id: 'catraca',    label: 'Catraca',    icon: '⚙️', desc: 'Nassau com press a cada 1 buraco (individual) — aposta inicial de Front/Back vale dobro do press' },
  { id: 'medal',      label: 'Medal',      icon: '🎖️', desc: 'Stroke play: 3 jogos (Front 9 / Back 9 / Total). Todos apostam em cada um, menor total líquido leva o pote' },
  { id: 'skins',     label: 'Skins',      icon: '💰', desc: 'Cada buraco vale 1 skin. Empates acumulam.' },
  { id: 'stableford',label: 'Stableford', icon: '📊', desc: 'Pontos por buraco (birdie=3, par=2, bogey=1)' },
  { id: 'sindicato', label: 'Sindicato',  icon: '🤝', desc: 'Só 3 ou 4 jogadores: 6 pts por buraco (4-2-0) ou 12 pts (6-4-2-0). Pote dividido por colocação' },
]

// Sindicato só existe com 3 ou 4 jogadores (Six / Twelves).
const SINDICATO_SIZES = [3, 4]
const POSITION_LABELS = ['1º', '2º', '3º', '4º']

// Match Play e Catraca reaproveitam toda a estrutura do Nassau (Front/Back/
// Total, duplas, confrontos individuais) — o que muda entre os três é só o
// intervalo de press (e, no Catraca, o valor da aposta inicial de Front/Back),
// tudo resolvido lá no ScorecardScreen.
const isNassauLike = (format) => format === 'nassau' || format === 'matchplay' || format === 'catraca'

export default function SetupScreen({ onStart, onBack, session }) {
  const [format,     setFormat]     = useState('nassau')
  const [numPlayers, setNumPlayers] = useState(4)
  const [players,    setPlayers]    = useState([
    { name: '', handicap: 0 },
    { name: '', handicap: 0 },
    { name: '', handicap: 0 },
    { name: '', handicap: 0 },
  ])
  const [course,     setCourse]     = useState(COURSES[0])
  const [si,         setSi]         = useState([...COURSES[0].si])
  const [par,        setPar]        = useState([...COURSES[0].par])
  const [teamA,      setTeamA]      = useState([0, 1])
  const [teamB,      setTeamB]      = useState([2, 3])
  const [teamsEnabled, setTeamsEnabled] = useState(true)
  const [playWithin, setPlayWithin] = useState(false)
  const [playsIndividual, setPlaysIndividual] = useState([true, true, true, true])
  const [betValues,  setBetValues]  = useState({ frontVal: 20, backVal: 20, totalVal: 40 })
  const [betUnit,    setBetUnit]    = useState(20)
  // Medal adicional: aposta extra de stroke play (Front/Back/Total, valores
  // próprios) que roda em paralelo ao formato principal — ex.: a quadra joga
  // Nassau e ainda quer um Medal valendo outro valor.
  const [medalSideOn,   setMedalSideOn]   = useState(false)
  const [medalSideVals, setMedalSideVals] = useState({ frontVal: 10, backVal: 10, totalVal: 20 })
  // Sindicato: pote total (cada um entra com pote ÷ nº de jogadores) e a
  // divisão do pote por colocação, em %, separada para 3 e 4 jogadores.
  const [potValue,   setPotValue]   = useState(120)
  const [sindPct,    setSindPct]    = useState({
    3: [...SINDICATO_DEFAULT_PCT[3]],
    4: [...SINDICATO_DEFAULT_PCT[4]],
  })
  const [savedPlayers, setSavedPlayers] = useState([]) // jogadores parceiros cadastrados
  const [friends,      setFriends]      = useState([]) // amigos conectados (contas vinculáveis)
  const [savedCourses, setSavedCourses] = useState([]) // campos customizados cadastrados
  const [courseQuery,  setCourseQuery]  = useState('') // busca na lista de campos
  const [newCourseName, setNewCourseName] = useState('')
  const [newCourseCity, setNewCourseCity] = useState('') // "Cidade, UF" (opcional)
  const [savingCourse,  setSavingCourse]  = useState(false)
  const [courseSaved,   setCourseSaved]   = useState(false)
  const [courseError,   setCourseError]   = useState('')

  // Pré-preenche Jogador 1 com dados do perfil logado
  useEffect(() => {
    const meta = session?.user?.user_metadata
    if (meta) {
      setPlayers(prev => prev.map((p, i) =>
        i === 0
          ? { name: myNickname(session.user), handicap: meta.handicap || 0, userId: session.user.id }
          : p
      ))
    }
  }, [session])

  // Amigos conectados — aparecem com ✓ nas sugestões e ficam vinculados à rodada
  useEffect(() => {
    if (!session?.user?.id) return
    listFriends(session.user.id).then(setFriends).catch(() => setFriends([]))
  }, [session?.user?.id])

  // Carrega os jogadores parceiros já cadastrados, para sugerir nos campos de nome
  useEffect(() => {
    if (!session?.user?.id) return
    supabase.from('saved_players').select('name,handicap')
      .eq('user_id', session.user.id)
      .order('last_used_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) console.error('Erro ao carregar jogadores parceiros:', error.message)
        else if (data) setSavedPlayers(data)
      })
  }, [session?.user?.id])

  // Carrega os campos customizados cadastrados (por qualquer usuário do grupo)
  useEffect(() => {
    supabase.from('saved_courses').select('*')
      .order('name', { ascending: true })
      .then(({ data, error }) => {
        if (error) console.error('Erro ao carregar campos cadastrados:', error.message)
        else if (data) setSavedCourses(data)
      })
  }, [])

  const updPlayer = (i, f, v) =>
    setPlayers(prev => prev.map((p, pi) =>
      pi === i ? { ...p, [f]: f === 'handicap' ? Number(v) : v } : p
    ))

  // Sugestões de nome: amigos conectados (✓) primeiro, depois parceiros salvos
  // que não são amigos. O handicap do amigo vem do último uso salvo, se houver.
  const savedByName = Object.fromEntries(savedPlayers.map(s => [s.name.trim().toLowerCase(), s]))
  const friendNames = new Set(friends.map(f => f.nickname.trim().toLowerCase()))
  // Dois amigos (ou você e um amigo) com o mesmo apelido: a lista mostra o
  // nome completo ao lado, e no cartão entra "Apelido + inicial" pra não
  // ficarem dois jogadores com nome igual na mesma rodada.
  const nickCount = {}
  for (const n of [myNickname(session?.user), ...friends.map(f => f.nickname)]) {
    const k = (n || '').trim().toLowerCase(); if (k) nickCount[k] = (nickCount[k] || 0) + 1
  }
  const disambig = (f) => {
    const parts = (f.fullName || '').trim().split(/\s+/).filter(Boolean)
    if (parts.length < 2) return f.nickname
    const ini = parts[parts.length - 1][0].toUpperCase() + '.'
    return f.nickname.trim().endsWith(ini) ? f.nickname : `${f.nickname.trim()} ${ini}`
  }
  const suggestions = [
    ...friends.map(f => {
      const clash = nickCount[f.nickname.trim().toLowerCase()] > 1
      return {
        name: f.nickname, userId: f.id, friend: true,
        detail: clash ? (f.fullName || '') : '', cardName: clash ? disambig(f) : f.nickname,
        handicap: savedByName[f.nickname.trim().toLowerCase()]?.handicap ?? null,
      }
    }),
    ...savedPlayers.filter(s => !friendNames.has(s.name.trim().toLowerCase())),
  ]
  // Digitar à mão desfaz o vínculo (só o Jogador 1, que é você, continua vinculado)
  const typeName = (i, v) =>
    setPlayers(prev => prev.map((p, pi) => pi === i ? { ...p, name: v, userId: i === 0 ? p.userId : null } : p))
  const pickName = (i, s) =>
    setPlayers(prev => prev.map((p, pi) => pi === i ? {
      ...p, name: s.cardName || s.name, userId: i === 0 ? p.userId : (s.userId || null),
      handicap: s.handicap !== null && s.handicap !== undefined ? Number(s.handicap) : p.handicap,
    } : p))

  const toggleIndividual = (pi) =>
    setPlaysIndividual(prev => prev.map((v, i) => i === pi ? !v : v))

  const toggleTeam = (pi) => {
    if (teamA.includes(pi)) {
      if (teamA.length > 1) { setTeamA(teamA.filter(x => x !== pi)); setTeamB([...teamB, pi].sort()) }
    } else {
      if (teamB.length > 1) { setTeamB(teamB.filter(x => x !== pi)); setTeamA([...teamA, pi].sort()) }
    }
  }

  const selectCourse = (c) => {
    setCourse(c); setSi([...c.si]); setPar([...c.par])
    setNewCourseName(''); setNewCourseCity(c.city || ''); setCourseQuery('')
  }

  // Campos fixos do app + campos customizados cadastrados pelo grupo
  const courseList = [
    ...COURSES,
    ...savedCourses.map(c => ({ id: c.id, name: c.name, city: c.city || '', si: c.si, par: c.par })),
  ]

  // Busca por nome/cidade, pra não precisar rolar a lista toda — "Outro
  // campo" fica sempre à mão no topo, já que é um atalho, não um campo real.
  const q = courseQuery.trim().toLowerCase()
  const pinnedCourses = courseList.filter(c => c.name === 'Outro campo')
  const matchedCourses = courseList
    .filter(c => c.name !== 'Outro campo')
    .filter(c => !q || c.name.toLowerCase().includes(q) || (c.city || '').toLowerCase().includes(q))
  const visibleCourses = [...pinnedCourses, ...matchedCourses]

  // Já existe um campo (fixo do app ou cadastrado por qualquer pessoa do
  // grupo) com esse nome? Comparação sem diferenciar maiúsculas/acentos de
  // caixa, pra não deixar "dahma golf club" passar por nome livre só porque
  // a grafia mudou.
  const courseNameTaken = (name) => {
    const n = name.trim().toLowerCase()
    return [...COURSES, ...savedCourses].some(c => (c.name || '').trim().toLowerCase() === n)
  }

  const saveCourse = async () => {
    const name = newCourseName.trim()
    if (!name || !session?.user?.id) return
    // Uma vez que um campo existe (fixo ou cadastrado por alguém do grupo),
    // ele não pode ser sobrescrito salvando outro com o mesmo nome — nem
    // pelo próprio criador. Se os índices forem diferentes (ex.: tees
    // femininos), é preciso um nome distinto, ex. "Graciosa Country Club
    // (Feminino)".
    if (courseNameTaken(name)) {
      setCourseError(`Já existe um campo chamado "${name}". Para não alterar o que o grupo já usa, escolha um nome diferente (ex.: adicione "(Feminino)" ou outro complemento).`)
      return null
    }
    setSavingCourse(true)
    setCourseError('')
    // Cidade: sempre a que foi digitada no campo de cidade (tanto ao criar
    // "Outro campo" quanto ao salvar uma variação de um campo existente com
    // nome novo) — nunca herda silenciosamente a cidade do campo de origem.
    const city = newCourseCity.trim() || null
    const upsertCourse = (row) => supabase.from('saved_courses')
      .upsert(row, { onConflict: 'user_id,name' }).select('*').single()
    let { data, error } = await upsertCourse({ user_id: session.user.id, name, par, si, city })
    // Banco ainda sem a coluna "city": salva sem ela em vez de falhar
    if (error && /city/i.test(error.message || '')) {
      ;({ data, error } = await upsertCourse({ user_id: session.user.id, name, par, si }))
    }
    setSavingCourse(false)
    if (error) {
      // 23505 = unique_violation — alguém salvou o mesmo nome quase ao mesmo
      // tempo (corrida); a trava abaixo no banco é o backstop pra esse caso.
      setCourseError(
        error.code === '23505'
          ? `Já existe um campo chamado "${name}" (acabou de ser cadastrado). Escolha um nome diferente.`
          : (error.message || 'Não foi possível salvar o campo.')
      )
      return null
    }
    if (data) {
      setSavedCourses(prev => {
        const exists = prev.some(c => c.id === data.id)
        return exists ? prev.map(c => c.id === data.id ? data : c) : [...prev, data]
      })
      setCourse({ id: data.id, name: data.name, city: data.city || '', si: data.si, par: data.par })
      setNewCourseName(''); setNewCourseCity('')
      setCourseSaved(true)
      setTimeout(() => setCourseSaved(false), 2500)
      return { id: data.id, name: data.name, city: data.city || '', si: data.si, par: data.par }
    }
    return null
  }

  const isCustomCourse = course.id === 'custom'
  const nameClash = newCourseName.trim() !== '' && courseNameTaken(newCourseName)

  const isSindicato  = format === 'sindicato'
  const sindPctNow   = sindPct[numPlayers] || []
  const sindPctSum   = sindPctNow.reduce((a, b) => a + (Number(b) || 0), 0)
  const sindValid    = !isSindicato || (
    SINDICATO_SIZES.includes(numPlayers) && sindPctSum === 100 && potValue > 0
  )

  const chooseFormat = (id) => {
    setFormat(id)
    // Sindicato não aceita 2 jogadores — sobe para 3 automaticamente.
    if (id === 'sindicato' && !SINDICATO_SIZES.includes(numPlayers)) setNumPlayers(3)
  }

  const updSindPct = (pos, v) =>
    setSindPct(prev => ({
      ...prev,
      [numPlayers]: prev[numPlayers].map((x, i) => i === pos ? Number(v) : x),
    }))

  const activeNames = players.slice(0, numPlayers).map(p => p.name.trim().toLowerCase()).filter(Boolean)
  const dupName = activeNames.find((n, i) => activeNames.indexOf(n) !== i)
  const canStart = players.slice(0, numPlayers).every(p => p.name.trim()) && sindValid && !dupName

  const handleStart = async () => {
    // "Outro campo" com nome: salva o campo junto ao iniciar, pra ele ficar
    // na lista nas próximas rodadas (antes era preciso um botão à parte).
    let startCourse = course
    if (isCustomCourse && newCourseName.trim()) {
      const saved = await saveCourse()
      if (!saved) return // mostra o erro no quadro do campo e não inicia
      startCourse = saved
    }

    // Salva/atualiza os jogadores desta rodada como parceiros, pra sugerir
    // o nome (e o handicap) da próxima vez que você montar um jogo. Não
    // bloqueia o início da rodada — é feito em segundo plano.
    if (session?.user?.id) {
      const rows = players.slice(0, numPlayers)
        .filter(p => p.name.trim())
        .map(p => ({
          user_id: session.user.id,
          name: p.name.trim(),
          handicap: p.handicap,
          last_used_at: new Date().toISOString(),
        }))
      if (rows.length > 0) {
        supabase.from('saved_players')
          .upsert(rows, { onConflict: 'user_id,name' })
          .then(({ error }) => { if (error) console.error('Erro ao salvar jogadores parceiros:', error.message) })
      }
    }

    onStart({
      format,
      players: players.slice(0, numPlayers),
      course: startCourse, si, par,
      teamA, teamB, playWithin, teamsEnabled,
      playsIndividual: playsIndividual.slice(0, numPlayers),
      betValues: isSindicato
        ? { potValue, payoutPct: sindPctNow.map(Number) }
        : (isNassauLike(format) || format === 'medal') ? betValues : { frontVal: betUnit, backVal: betUnit, totalVal: betUnit },
      betUnit,
      numPlayers,
      // null quando desligado (ou quando o formato principal já é Medal)
      medalSide: medalSideOn && format !== 'medal' ? medalSideVals : null,
    })
  }

  const activeIndividualCount = playsIndividual.slice(0, numPlayers).filter(Boolean).length

  const inputStyle = {
    width: '100%',
    background: 'var(--panel)',
    border: '0.5px solid var(--border-strong)',
    borderRadius: 'var(--rr)',
    color: 'var(--cream)',
    fontFamily: 'var(--sans)',
    fontSize: 14,
    padding: '8px 10px',
  }

  const hcpStyle = {
    width: 46, height: 34,
    background: 'var(--panel)',
    border: '0.5px solid var(--border-strong)',
    borderRadius: 'var(--rr)',
    color: 'var(--cream)',
    fontFamily: 'var(--sans)',
    fontSize: 14, fontWeight: 700,
    textAlign: 'center',
  }

  const hcpBtnStyle = {
    width: 26, height: 34,
    background: 'var(--panel-weak)',
    border: '0.5px solid var(--border-strong)',
    borderRadius: 'var(--rr)',
    color: 'var(--gold)',
    fontFamily: 'var(--sans)',
    fontSize: 15, fontWeight: 700,
    cursor: 'pointer', flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  }

  const stepHcp = (i, delta) => {
    const cur = Number(players[i].handicap) || 0
    const next = Math.max(-10, Math.min(54, cur + delta))
    updPlayer(i, 'handicap', next)
  }

  return (
    <div className="screen">
      <header className="app-header">
        <button className="back-btn" onClick={onBack}>←</button>
        <span className="header-title" style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>
          ⛳ Caddie<span style={{ color: 'var(--gold)' }}>Stakes</span>
        </span>
        <div style={{ width: 60 }}/>
      </header>

      <div className="screen-body">

        {/* Formato */}
        <div className="card">
          <h2>Formato de jogo</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {FORMATS.map(f => (
              <button key={f.id}
                onClick={() => chooseFormat(f.id)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  padding: '12px 14px', borderRadius: 10, cursor: 'pointer',
                  background: format === f.id ? 'rgba(201,168,76,0.12)' : 'var(--panel)',
                  border: `0.5px solid ${format === f.id ? 'var(--gold)' : 'var(--border)'}`,
                  textAlign: 'left', fontFamily: 'var(--sans)',
                }}>
                <span style={{ fontSize: 22 }}>{f.icon}</span>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: format === f.id ? 'var(--gold)' : 'var(--cream)' }}>
                    {f.label}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted2)', marginTop: 2 }}>{f.desc}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Jogadores */}
        <div className="card">
          <h2>Jogadores</h2>
          <div className="toggle-row">
            {[2,3,4].map(n => (
              <button key={n}
                className={`toggle-btn${numPlayers === n ? ' active' : ''}`}
                disabled={isSindicato && !SINDICATO_SIZES.includes(n)}
                style={isSindicato && !SINDICATO_SIZES.includes(n) ? { opacity: 0.35, cursor: 'not-allowed' } : undefined}
                onClick={() => setNumPlayers(n)}>
                {n} jogadores
              </button>
            ))}
          </div>
          <div style={{
            fontSize: 11, color: 'var(--muted2)', lineHeight: 1.5,
            background: 'rgba(201,168,76,0.08)', border: '0.5px solid rgba(201,168,76,0.25)',
            borderRadius: 8, padding: '8px 10px', marginBottom: 10,
          }}>
            💡 Handicap <strong style={{ color: 'var(--gold)' }}>plus</strong> (melhor que zero)? Use o botão <strong>−</strong> até passar de 0 — o handicap fica <strong>negativo</strong> (ex.: -2), nunca positivo. O app calcula as tacadas dos outros automaticamente a partir disso.
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {Array.from({ length: numPlayers }, (_, i) => (
              <div key={i} style={{
                background: 'var(--panel)',
                borderRadius: 10, padding: '12px 14px',
                borderLeft: `2px solid ${i < 2 ? 'var(--blue)' : 'var(--red)'}`,
              }}>
                {i === 0 && (
                  <div style={{ fontSize: 10, color: 'var(--gold)', letterSpacing: '1px', marginBottom: 8 }}>
                    ★ Você
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <PlayerNameField
                    style={{ ...inputStyle, flex: 1, minWidth: 0 }}
                    placeholder={`Jogador ${i + 1}`}
                    value={players[i].name}
                    suggestions={i === 0 ? [] : suggestions}
                    linked={!!players[i].userId}
                    onChange={v => typeName(i, v)}
                    onPick={s => pickName(i, s)}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                    <span style={{ fontSize: 11, color: 'var(--muted2)', letterSpacing: '1px', marginRight: 2 }}>HCP</span>
                    <button type="button" style={hcpBtnStyle} onClick={() => stepHcp(i, -1)} aria-label="Diminuir handicap">−</button>
                    <input
                      type="number" min="-10" max="54"
                      style={hcpStyle}
                      value={players[i].handicap}
                      onChange={e => updPlayer(i, 'handicap', e.target.value)}
                    />
                    <button type="button" style={hcpBtnStyle} onClick={() => stepHcp(i, 1)} aria-label="Aumentar handicap">+</button>
                  </div>
                </div>
                {i === 0 && (
                  <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 6, letterSpacing: '0.3px' }}>
                    Handicap do seu perfil — ajuste conforme o tee de hoje
                  </div>
                )}
                {isNassauLike(format) && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, cursor: 'pointer' }}
                    onClick={() => toggleIndividual(i)}>
                    <div style={{
                      width: 32, height: 18, borderRadius: 9, padding: 2,
                      background: playsIndividual[i] ? 'var(--green2)' : 'var(--border-strong)',
                      transition: 'background .2s', flexShrink: 0,
                    }}>
                      <div style={{
                        width: 14, height: 14, background: '#fff', borderRadius: '50%',
                        transform: playsIndividual[i] ? 'translateX(14px)' : 'translateX(0)',
                        transition: 'transform .2s',
                      }}/>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--muted2)' }}>
                      Joga confrontos individuais ({playsIndividual[i] ? 'sim' : 'não'})
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
          {isNassauLike(format) && activeIndividualCount < 2 && (
            <p style={{ fontSize: 11, color: 'var(--red, #e05555)', marginTop: 10 }}>
              ⚠️ Com menos de 2 jogadores no individual, não haverá confrontos individuais nesta rodada{numPlayers === 4 ? ' (a dupla continua valendo normalmente)' : ''}.
            </p>
          )}
        </div>

        {/* Duplas — Nassau/Match Play com 4 jogadores */}
        {isNassauLike(format) && numPlayers === 4 && (
          <div className="card">
            <h2>Formação das duplas</h2>
            {/* Toggle mestre: liga/desliga o jogo em duplas. Desligado, os 4
                jogadores disputam só os confrontos individuais entre si (todos
                contra todos) e nenhum dinheiro de "dupla A vs dupla B" entra
                no resultado. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', marginBottom: 14 }}
              onClick={() => setTeamsEnabled(v => !v)}>
              <div style={{
                width: 44, height: 24, borderRadius: 12, padding: 2,
                background: teamsEnabled ? 'var(--green2)' : 'var(--border-strong)',
                transition: 'background .2s', flexShrink: 0,
              }}>
                <div style={{
                  width: 20, height: 20, background: '#fff', borderRadius: '50%',
                  transform: teamsEnabled ? 'translateX(20px)' : 'translateX(0)',
                  transition: 'transform .2s',
                }}/>
              </div>
              <span style={{ fontSize: 13, color: 'var(--cream)' }}>
                Jogar em duplas ({teamsEnabled ? 'sim' : 'não'})
              </span>
            </div>
            {!teamsEnabled && (
              <p style={{ fontSize: 11, color: 'var(--muted2)', lineHeight: 1.5, marginBottom: 4 }}>
                Sem duplas: os 4 jogadores disputam só os confrontos individuais entre si (todos contra todos), sem aposta de dupla A vs dupla B.
              </p>
            )}
            {teamsEnabled && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
                  {Array.from({ length: 4 }, (_, i) => (
                    <button key={i}
                      onClick={() => toggleTeam(i)}
                      style={{
                        padding: '10px 8px', borderRadius: 10, cursor: 'pointer',
                        border: `1.5px solid ${teamA.includes(i) ? 'var(--blue)' : 'var(--red)'}`,
                        background: teamA.includes(i) ? 'rgba(74,122,204,0.12)' : 'rgba(170,68,68,0.12)',
                        fontFamily: 'var(--sans)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
                      }}>
                      <span style={{ fontSize: 9, textTransform: 'uppercase', letterSpacing: '1.5px', color: teamA.includes(i) ? 'var(--blue)' : 'var(--red)', fontWeight: 600 }}>
                        {teamA.includes(i) ? 'Dupla A' : 'Dupla B'}
                      </span>
                      <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--cream)' }}>
                        {players[i].name || `J${i+1}`}
                      </span>
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 12 }}>
                  <span style={{ color: 'var(--blue)' }}>A: {teamA.map(i => players[i].name || `J${i+1}`).join(' / ')}</span>
                  <span style={{ color: 'var(--red)' }}>B: {teamB.map(i => players[i].name || `J${i+1}`).join(' / ')}</span>
                </div>
                {/* Toggle individual dentro da dupla */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', paddingTop: 10, borderTop: '0.5px solid var(--border)' }}
                  onClick={() => setPlayWithin(v => !v)}>
                  <div style={{
                    width: 44, height: 24, borderRadius: 12, padding: 2,
                    background: playWithin ? 'var(--green2)' : 'var(--border-strong)',
                    transition: 'background .2s', flexShrink: 0,
                  }}>
                    <div style={{
                      width: 20, height: 20, background: '#fff', borderRadius: '50%',
                      transform: playWithin ? 'translateX(20px)' : 'translateX(0)',
                      transition: 'transform .2s',
                    }}/>
                  </div>
                  <span style={{ fontSize: 13, color: 'var(--cream)' }}>
                    Individual dentro da dupla ({playWithin ? 'sim' : 'não'})
                  </span>
                </div>
              </>
            )}
          </div>
        )}

        {/* Apostas */}
        <div className="card">
          <h2>Valores das apostas (R$)</h2>
          {format === 'medal' && (
            <div style={{ fontSize: 12, color: 'var(--muted2)', lineHeight: 1.5, marginBottom: 12, padding: '10px 12px', background: 'rgba(201,168,76,0.06)', border: '0.5px solid var(--border-gold)', borderRadius: 8 }}>
              💡 No Medal, o valor é o que <strong>cada jogador</strong> aposta em cada jogo. Ex.: {numPlayers} jogadores a R$ {betValues.frontVal} no Front 9 → pote de R$ {betValues.frontVal * numPlayers}, todo pro menor total líquido do Front.
            </div>
          )}
          {format === 'catraca' && (
            <div style={{ fontSize: 12, color: 'var(--muted2)', lineHeight: 1.5, marginBottom: 12, padding: '10px 12px', background: 'rgba(201,168,76,0.06)', border: '0.5px solid var(--border-gold)', borderRadius: 8 }}>
              💡 No Catraca, o valor de Front 9 e Back 9 é o valor de <strong>cada press</strong> — a primeira aposta da volta (antes de qualquer press) já entra valendo o <strong>dobro</strong> disso. Ex.: Front 9 = 5 → a volta em si vale 10, e cada press que nascer no meio dela vale 5. O Total 18 não tem press e vale exatamente o que você digitar.
            </div>
          )}
          {isSindicato ? (
            <SindicatoBetConfig
              numPlayers={numPlayers}
              potValue={potValue}
              setPotValue={setPotValue}
              pct={sindPctNow}
              pctSum={sindPctSum}
              onPct={updSindPct}
              onReset={() => setSindPct(prev => ({ ...prev, [numPlayers]: [...SINDICATO_DEFAULT_PCT[numPlayers]] }))}
            />
          ) : (isNassauLike(format) || format === 'medal') ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              {[['frontVal','Front 9'],['backVal','Back 9'],['totalVal','Total 18']].map(([k,l]) => (
                <div key={k} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                  <div style={{ fontSize: 10, color: 'var(--muted2)', textTransform: 'uppercase', letterSpacing: '1px' }}>{l}</div>
                  <input type="number" min="1"
                    style={{ width: 70, height: 44, background: 'var(--panel)', border: '0.5px solid var(--border-strong)', borderRadius: 8, color: 'var(--gold)', fontSize: 18, fontWeight: 700, textAlign: 'center', fontFamily: 'var(--serif)' }}
                    value={betValues[k]}
                    onChange={e => setBetValues(prev => ({ ...prev, [k]: Number(e.target.value) }))}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ fontSize: 11, color: 'var(--muted2)', textTransform: 'uppercase', letterSpacing: '1px' }}>
                {format === 'skins' ? 'Valor por Skin' : 'Valor por Ponto'}
              </div>
              <input type="number" min="1"
                style={{ width: 80, height: 44, background: 'var(--panel)', border: '0.5px solid var(--border-strong)', borderRadius: 8, color: 'var(--gold)', fontSize: 20, fontWeight: 700, textAlign: 'center', fontFamily: 'var(--serif)' }}
                value={betUnit}
                onChange={e => setBetUnit(Number(e.target.value))}
              />
              <span style={{ color: 'var(--muted2)', fontSize: 13 }}>R$</span>
            </div>
          )}
          {(format === 'skins' || format === 'stableford') && (
            <div style={{ fontSize: 11, color: 'var(--muted2)', lineHeight: 1.5, marginTop: 10 }}>
              {format === 'skins'
                ? `Quem ganha um skin recebe R$ ${betUnit} de cada adversário.`
                : `Cada jogador acerta com cada adversário a diferença de pontos × R$ ${betUnit}. Ex.: 38 × 34 pontos → R$ ${betUnit * 4}.`}
            </div>
          )}
        </div>

        {/* Medal adicional — aposta extra em paralelo ao formato principal */}
        {format !== 'medal' && (
          <div className="card">
            <h2>Aposta extra</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}
              onClick={() => setMedalSideOn(v => !v)}>
              <div style={{
                width: 44, height: 24, borderRadius: 12, padding: 2,
                background: medalSideOn ? 'var(--green2)' : 'var(--border-strong)',
                transition: 'background .2s', flexShrink: 0,
              }}>
                <div style={{
                  width: 20, height: 20, background: '#fff', borderRadius: '50%',
                  transform: medalSideOn ? 'translateX(20px)' : 'translateX(0)',
                  transition: 'transform .2s',
                }}/>
              </div>
              <span style={{ fontSize: 13, color: 'var(--cream)' }}>
                🎖️ Somar um Medal ({medalSideOn ? 'sim' : 'não'})
              </span>
            </div>
            <p style={{ fontSize: 11, color: 'var(--muted2)', lineHeight: 1.5, marginTop: 8, marginBottom: medalSideOn ? 12 : 0 }}>
              Além do {FORMATS.find(f => f.id === format)?.label}, a rodada também vale um Medal (stroke play líquido, todos contra todos): cada jogador aposta o valor de cada trecho, e o menor total leva o pote daquele trecho. Valores independentes da aposta principal — use 0 pra deixar um trecho de fora.
            </p>
            {medalSideOn && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                {[['frontVal','Front 9'],['backVal','Back 9'],['totalVal','Total 18']].map(([k,l]) => (
                  <div key={k} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                    <div style={{ fontSize: 10, color: 'var(--muted2)', textTransform: 'uppercase', letterSpacing: '1px' }}>{l}</div>
                    <input type="number" min="0"
                      style={{ width: 70, height: 44, background: 'var(--panel)', border: '0.5px solid var(--border-strong)', borderRadius: 8, color: 'var(--gold)', fontSize: 18, fontWeight: 700, textAlign: 'center', fontFamily: 'var(--serif)' }}
                      value={medalSideVals[k]}
                      onChange={e => setMedalSideVals(prev => ({ ...prev, [k]: Math.max(0, Number(e.target.value)) }))}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Campo */}
        <div className="card">
          <h2>Campo</h2>
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
            padding: '10px 12px', borderRadius: 10, marginBottom: 10,
            background: 'rgba(201,168,76,0.08)', border: '0.5px solid var(--gold)',
          }}>
            <div>
              <div style={{ fontSize: 10, color: 'var(--muted2)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 2 }}>
                Campo selecionado
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--gold)' }}>{course.name}</div>
              {course.city && <div style={{ fontSize: 11, color: 'var(--muted2)' }}>{course.city}</div>}
            </div>
          </div>
          <input
            style={{ ...inputStyle, marginBottom: 8 }}
            placeholder="🔎 Buscar campo por nome ou cidade..."
            value={courseQuery}
            onChange={e => setCourseQuery(e.target.value)}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
            {visibleCourses.length === 0 ? (
              <p style={{ fontSize: 12, color: 'var(--muted2)', padding: '6px 2px' }}>Nenhum campo encontrado para "{courseQuery}".</p>
            ) : visibleCourses.map(c => (
              <button key={c.id}
                onClick={() => selectCourse(c)}
                style={{
                  padding: '11px 14px', borderRadius: 10, cursor: 'pointer', textAlign: 'left',
                  border: `0.5px solid ${course.id === c.id ? 'var(--gold)' : 'var(--border)'}`,
                  background: course.id === c.id ? 'rgba(201,168,76,0.08)' : 'var(--panel)',
                  fontFamily: 'var(--sans)',
                }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: course.id === c.id ? 'var(--gold)' : 'var(--cream)' }}>{c.name}</div>
                {c.city && <div style={{ fontSize: 11, color: 'var(--muted2)', marginTop: 2 }}>{c.city}</div>}
              </button>
            ))}
          </div>
        </div>

        {/* Par + SI */}
        <div className="card">
          <h2>Par e Índice Stroke — {isCustomCourse ? (newCourseName.trim() || 'campo novo') : course.name}</h2>
          {isCustomCourse ? (
            <div style={{ marginBottom: 12 }}>
              <div className="field-label">Nome do campo</div>
              <input style={{ ...inputStyle, marginBottom: 6 }} placeholder="Nome completo — ex.: Clube Curitibano" maxLength={40}
                value={newCourseName} onChange={e => setNewCourseName(e.target.value)}/>
              <input style={{ ...inputStyle, marginBottom: 4 }} placeholder="Cidade, UF — ex.: Curitiba, PR (opcional)" maxLength={40}
                value={newCourseCity} onChange={e => setNewCourseCity(e.target.value)}/>
              <div style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.5 }}>
                {newCourseName.trim()
                  ? 'O campo é salvo ao iniciar a rodada e fica na lista para você e seu grupo nas próximas.'
                  : 'Sem nome, o par e o SI valem só para esta rodada e não ficam salvos.'}
              </div>
              {nameClash && (
                <p style={{ fontSize: 12, color: 'var(--red, #e05555)', marginTop: 6 }}>
                  ⚠️ Já existe um campo chamado "{newCourseName.trim()}". Use outro nome (ex.: complemente com a cidade ou "(Feminino)") pra não entrar em conflito com o campo que o grupo já usa.
                </p>
              )}
              {courseError && (
                <p style={{ fontSize: 12, color: 'var(--red, #e05555)', marginTop: 6 }}>⚠️ Não foi possível salvar o campo: {courseError}</p>
              )}
            </div>
          ) : (
          <p style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 10 }}>
            Ajuste os valores se precisar — dá pra salvar como um campo novo logo abaixo.
          </p>
          )}
          <div style={{ marginBottom: 4, fontSize: 10, color: 'var(--muted2)', letterSpacing: '0.5px' }}>PAR</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(9,1fr)', gap: 5, marginBottom: 10 }}>
            {Array.from({ length: 18 }, (_, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                <div style={{ fontSize: 9, color: 'var(--muted2)' }}>B{i+1}</div>
                <input type="number" min="3" max="6"
                  style={{ width: '100%', background: 'var(--panel)', border: '0.5px solid var(--border)', borderRadius: 5, color: 'var(--cream)', fontSize: 11, fontWeight: 600, padding: '3px 2px', textAlign: 'center', fontFamily: 'var(--sans)' }}
                  value={par[i]}
                  onChange={e => setPar(prev => prev.map((v,vi) => vi===i ? Number(e.target.value) : v))}
                />
              </div>
            ))}
          </div>
          <div style={{ marginBottom: 4, fontSize: 10, color: 'var(--muted2)', letterSpacing: '0.5px' }}>STROKE INDEX</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(9,1fr)', gap: 5 }}>
            {Array.from({ length: 18 }, (_, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                <div style={{ fontSize: 9, color: 'var(--muted2)' }}>B{i+1}</div>
                <input type="number" min="1" max="18"
                  style={{ width: '100%', background: 'var(--panel)', border: '0.5px solid var(--border)', borderRadius: 5, color: 'var(--cream)', fontSize: 11, fontWeight: 600, padding: '3px 2px', textAlign: 'center', fontFamily: 'var(--sans)' }}
                  value={si[i]}
                  onChange={e => setSi(prev => prev.map((v,vi) => vi===i ? Number(e.target.value) : v))}
                />
              </div>
            ))}
          </div>
        </div>

        {/* Salvar variação de um campo da lista como campo novo (para "Outro
            campo" o nome e a cidade ficam no topo e o campo é salvo ao
            iniciar) */}
        {!isCustomCourse && <div className="card">
          <h2>Salvar como campo novo</h2>
          <p style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 10 }}>
            Dê um nome (e a cidade correta, se for diferente de {course.city || 'a do campo atual'}) e salve os valores de Par/SI acima como um campo novo — ele fica disponível pra você (e pro seu grupo) escolher nas próximas rodadas.
          </p>
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <input
              style={{ ...inputStyle, flex: 1 }}
              placeholder="Nome do campo"
              value={newCourseName}
              onChange={e => setNewCourseName(e.target.value)}
            />
            <button className="btn-secondary" onClick={saveCourse} disabled={!newCourseName.trim() || savingCourse || nameClash}
              style={{ width: 'auto', flex: '0 0 auto', whiteSpace: 'nowrap', padding: '0 16px', marginBottom: 0 }}>
              {savingCourse ? 'Salvando...' : courseSaved ? '✓ Salvo' : '💾 Salvar'}
            </button>
          </div>
          <input
            style={inputStyle}
            placeholder="Cidade, UF — ex.: São Paulo, SP (opcional)"
            maxLength={40}
            value={newCourseCity}
            onChange={e => setNewCourseCity(e.target.value)}
          />
          {nameClash && (
            <p style={{ fontSize: 12, color: 'var(--red, #e05555)', marginTop: 8 }}>
              ⚠️ Já existe um campo chamado "{newCourseName.trim()}". Use outro nome (ex.: complemente com a cidade ou "(Feminino)") pra não entrar em conflito com o campo que o grupo já usa.
            </p>
          )}
          {courseError && (
            <p style={{ fontSize: 12, color: 'var(--red, #e05555)', marginTop: 8 }}>
              ⚠️ {courseError}
            </p>
          )}
        </div>}

        {dupName && (
          <p style={{ fontSize: 12, color: 'var(--red, #e05555)', margin: '0 0 10px', lineHeight: 1.5 }}>
            ⚠️ Dois jogadores com o mesmo nome. Diferencie com a inicial do sobrenome (ex.: "Alexandre G.").
          </p>
        )}
        <button className="btn-primary" onClick={handleStart} disabled={!canStart || savingCourse}>
          {savingCourse ? 'Salvando o campo...' : 'Iniciar Rodada →'}
        </button>

      </div>
    </div>
  )
}

// Configuração de aposta do Sindicato: valor do pote + divisão por colocação.
function SindicatoBetConfig({ numPlayers, potValue, setPotValue, pct, pctSum, onPct, onReset }) {
  const ante = potValue / numPlayers
  const fmt = v => Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ',')
  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--muted2)', lineHeight: 1.5, marginBottom: 12, padding: '10px 12px', background: 'rgba(201,168,76,0.06)', border: '0.5px solid var(--border-gold)', borderRadius: 8 }}>
        💡 {numPlayers === 3 ? 'Six' : 'Twelves'}: cada buraco distribui <strong>{numPlayers === 3 ? '6 pontos (4-2-0)' : '12 pontos (6-4-2-0)'}</strong> pelo score líquido. Empates somam os pontos das posições e dividem igual. No fim, o pote é pago pela colocação final em pontos.
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
        <div style={{ fontSize: 11, color: 'var(--muted2)', textTransform: 'uppercase', letterSpacing: '1px' }}>Pote total</div>
        <input type="number" min="1"
          style={{ width: 90, height: 44, background: 'var(--panel)', border: '0.5px solid var(--border-strong)', borderRadius: 8, color: 'var(--gold)', fontSize: 20, fontWeight: 700, textAlign: 'center', fontFamily: 'var(--serif)' }}
          value={potValue}
          onChange={e => setPotValue(Number(e.target.value))}
        />
        <span style={{ color: 'var(--muted2)', fontSize: 13 }}>R$</span>
      </div>
      <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 14 }}>
        Cada jogador entra com R$ {fmt(ante)} ({numPlayers} × R$ {fmt(ante)} = R$ {fmt(potValue)})
      </div>

      <div style={{ fontSize: 10, color: 'var(--muted2)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 6 }}>
        Divisão do pote por colocação (%)
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${numPlayers}, 1fr)`, gap: 8 }}>
        {pct.map((v, pos) => (
          <div key={pos} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <div style={{ fontSize: 11, color: 'var(--muted2)', fontWeight: 700 }}>{POSITION_LABELS[pos]}</div>
            <input type="number" min="0" max="100"
              style={{ width: '100%', maxWidth: 70, height: 40, background: 'var(--panel)', border: '0.5px solid var(--border-strong)', borderRadius: 8, color: 'var(--gold)', fontSize: 16, fontWeight: 700, textAlign: 'center', fontFamily: 'var(--serif)' }}
              value={v}
              onChange={e => onPct(pos, e.target.value)}
            />
            <div style={{ fontSize: 10, color: 'var(--muted)', textAlign: 'center', lineHeight: 1.4 }}>
              leva R$ {fmt(potValue * (Number(v) || 0) / 100)}
              {(() => {
                const net = potValue * (Number(v) || 0) / 100 - ante
                return <div style={{ fontWeight: 700, color: net > 0 ? 'var(--green2, #5dba7a)' : net < 0 ? 'var(--red, #e05555)' : 'var(--muted2)' }}>
                  saldo {net > 0 ? '+' : net < 0 ? '−' : ''}{fmt(Math.abs(net))}
                </div>
              })()}
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: pctSum === 100 ? 'var(--green2, #4caf50)' : 'var(--red, #e05555)' }}>
          {pctSum === 100 ? '✓ Soma 100%' : `⚠️ Soma ${pctSum}% — precisa fechar 100%`}
        </span>
        <button type="button" onClick={onReset}
          style={{ background: 'none', border: 'none', color: 'var(--muted2)', fontSize: 11, textDecoration: 'underline', cursor: 'pointer', fontFamily: 'var(--sans)' }}>
          Restaurar padrão
        </button>
      </div>
    </div>
  )
}

// Campo de nome de jogador com sugestões dos parceiros já cadastrados
// (tabela saved_players). Autocomplete próprio em vez de <datalist> porque
// o Safari no iPhone não exibe as sugestões do datalist de forma confiável.
function PlayerNameField({ style, placeholder, value, suggestions, onChange, onPick, linked }) {
  const [open, setOpen] = useState(false)

  const q = value.trim().toLowerCase()
  const filtered = (suggestions || [])
    // Esconde o nome já escolhido — mas, sem vínculo, mantém os amigos com
    // esse apelido visíveis (pode haver dois "Alexandre" pra escolher)
    .filter(s => s.name.toLowerCase() !== q || (s.friend && !linked))
    .filter(s => !q || s.name.toLowerCase().includes(q))
    .slice(0, 6)

  return (
    <div style={{ position: 'relative', flex: 1 }}>
      <input
        style={style}
        placeholder={placeholder}
        value={value}
        onChange={e => { onChange(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {linked && (
        <span title="Conta vinculada" style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--green2, #5dba7a)', fontWeight: 700, fontSize: 14, pointerEvents: 'none' }}>✓</span>
      )}
      {open && filtered.length > 0 && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 30,
          background: 'var(--sheet-bg)', border: '1px solid var(--border-strong)',
          borderRadius: 10, marginTop: 4, maxHeight: 180, overflowY: 'auto',
          boxShadow: '0 8px 20px rgba(0,0,0,0.4)',
        }}>
          {filtered.map(s => (
            <div key={(s.userId || '') + s.name}
              onMouseDown={() => { onPick(s); setOpen(false) }}
              style={{
                padding: '9px 12px', fontSize: 13, color: 'var(--cream)', cursor: 'pointer',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              }}>
              <span>{s.name}{s.friend && <span style={{ color: 'var(--green2, #5dba7a)', fontWeight: 700 }}> ✓{s.detail ? '' : ' amigo'}</span>}{s.detail && <span style={{ display: 'block', fontSize: 11, color: 'var(--muted2)' }}>{s.detail}</span>}</span>
              <span style={{ fontSize: 10, color: 'var(--muted2)' }}>{s.handicap !== null && s.handicap !== undefined ? `HCP ${s.handicap}` : ''}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
