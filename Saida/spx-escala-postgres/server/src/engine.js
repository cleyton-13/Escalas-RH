// Motor de regras de negócio - reprodução fiel do engine original do portal (engine-DCE7Rj54.js)
// Usado no servidor (dashboard/relatórios) e espelhado no frontend (validação em tempo real)

const GRUPOS = [
  { value: 'atendente', label: 'Atendentes' },
  { value: 'radiologia', label: 'Radiologia' },
  { value: 'enfermagem', label: 'Enfermagem' },
  { value: 'jovem_aprendiz', label: 'Jovem Aprendiz' },
];

const NOMES_DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const NOMES_DIAS_EXT = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

function nomeGrupo(value) {
  return (GRUPOS.find(g => g.value === value) || {}).label || value;
}

function minDe(hora) {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + (m || 0);
}

// Horas trabalhadas de um lançamento (apenas tipo trabalho com início e fim)
function horasMin(lanc) {
  if (lanc.tipo !== 'trabalho' || !lanc.hora_inicio || !lanc.hora_fim) return 0;
  let diff = minDe(lanc.hora_fim) - minDe(lanc.hora_inicio);
  if (diff <= 0) diff += 1440; // plantão noturno cruzando a meia-noite
  return Math.max(0, diff - (lanc.intervalo_min || 0));
}

function horasDecimal(lanc) {
  return horasMin(lanc) / 60;
}

function formatHoras(v) {
  const negativo = v < 0 ? '-' : '';
  const abs = Math.abs(v);
  const h = Math.floor(abs);
  const m = Math.round((abs - h) * 60);
  return `${negativo}${h}h${String(m).padStart(2, '0')}`;
}

function diaSemana(dataISO) {
  return new Date(dataISO + 'T00:00:00').getDay();
}

function nomeDia(i) {
  return NOMES_DIAS[i] || '';
}

function segundaDe(data) {
  const d = new Date(data);
  const dia = d.getDay();
  const delta = dia === 0 ? -6 : 1 - dia;
  d.setDate(d.getDate() + delta);
  d.setHours(0, 0, 0, 0);
  return d;
}

function semanaDe(data) {
  const base = segundaDe(data);
  return Array.from({ length: 7 }).map((_, e) => {
    const d = new Date(base);
    d.setDate(base.getDate() + e);
    return {
      iso: d.toISOString().slice(0, 10),
      diaSemana: d.getDay(),
      label: `${nomeDia(d.getDay())} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`,
    };
  });
}

// Validações de regra: retorna lista de problemas (erro/aviso)
function validarRegra(lancamentos, regra) {
  const problemas = [];
  const porColabData = new Map();
  for (const l of lancamentos) {
    const chave = `${l.colaborador_id}|${l.data}`;
    const arr = porColabData.get(chave) || [];
    arr.push(l);
    porColabData.set(chave, arr);
  }

  for (const [, lista] of porColabData) {
    const trabalhos = lista
      .filter(s => s.hora_inicio && s.hora_fim && s.tipo === 'trabalho')
      .sort((s, f) => String(s.hora_inicio).localeCompare(String(f.hora_inicio)));
    for (let s = 1; s < trabalhos.length; s++) {
      if (minDe(trabalhos[s].hora_inicio) < minDe(trabalhos[s - 1].hora_fim)) {
        problemas.push({ severity: 'erro', codigo: 'sobreposicao', mensagem: `Sobreposição de horários em ${trabalhos[s].data}.`, escala_id: trabalhos[s].id, colaborador_id: trabalhos[s].colaborador_id });
      }
    }
  }

  for (const l of lancamentos) {
    if (l.tipo !== 'trabalho') continue;
    if ((l.intervalo_min || 0) < regra.intervalo_min) {
      problemas.push({ severity: 'erro', codigo: 'intervalo', mensagem: `Intervalo mínimo de ${regra.intervalo_min}min não atingido em ${l.data}.`, escala_id: l.id, colaborador_id: l.colaborador_id });
    }
    if (regra.janela_inicio && l.hora_inicio && minDe(l.hora_inicio) < minDe(regra.janela_inicio)) {
      problemas.push({ severity: 'erro', codigo: 'janela_inicio', mensagem: `Início antes da janela permitida (${String(regra.janela_inicio).slice(0, 5)}).`, escala_id: l.id, colaborador_id: l.colaborador_id });
    }
    if (regra.janela_fim && l.hora_fim && minDe(l.hora_fim) > minDe(regra.janela_fim)) {
      problemas.push({ severity: 'erro', codigo: 'janela_fim', mensagem: `Fim após janela permitida (${String(regra.janela_fim).slice(0, 5)}).`, escala_id: l.id, colaborador_id: l.colaborador_id });
    }
    if (regra.limite_diario != null && horasDecimal(l) > regra.limite_diario + 1e-6) {
      problemas.push({ severity: 'erro', codigo: 'limite_diario', mensagem: `Excede limite diário de ${regra.limite_diario}h em ${l.data}.`, escala_id: l.id, colaborador_id: l.colaborador_id });
    }
    const dia = diaSemana(l.data);
    // Postgres (jsonb) já entrega array; SQLite entregava texto JSON.
    const bloqueados = Array.isArray(regra.dias_bloqueados) ? regra.dias_bloqueados : JSON.parse(regra.dias_bloqueados || '[]');
    if (bloqueados.includes(dia)) {
      problemas.push({ severity: 'erro', codigo: 'dia_bloqueado', mensagem: `Dia ${nomeDia(dia)} bloqueado pela regra (use tipo "curso" se aplicável).`, escala_id: l.id, colaborador_id: l.colaborador_id });
    }
  }

  const totais = new Map();
  for (const l of lancamentos) totais.set(l.colaborador_id, (totais.get(l.colaborador_id) || 0) + horasDecimal(l));
  for (const [colab, total] of totais) {
    if (total > regra.limite_semanal + 1e-6) {
      problemas.push({ severity: 'erro', codigo: 'limite_semanal', mensagem: `Excede ${regra.limite_semanal}h/semana (${formatHoras(total)}).`, colaborador_id: colab });
    } else if (total >= regra.limite_semanal * 0.9) {
      problemas.push({ severity: 'aviso', codigo: 'limite_semanal_perto', mensagem: `Próximo do limite semanal (${formatHoras(total)} / ${regra.limite_semanal}h).`, colaborador_id: colab });
    }
  }
  return problemas;
}

function ePlantaoNoturno(lanc) {
  return lanc.tipo === 'trabalho' && lanc.hora_inicio && lanc.hora_fim && minDe(lanc.hora_fim) <= minDe(lanc.hora_inicio);
}

function somarDias(iso, dias) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + dias);
  return d.toISOString().slice(0, 10);
}

// Alertas por colaborador (carga contratada, descanso noturno, folga semanal)
function validarAlertas(lancamentos, colaboradores) {
  const problemas = [];
  const porColab = new Map();
  for (const l of lancamentos) {
    const arr = porColab.get(l.colaborador_id) || [];
    arr.push(l);
    porColab.set(l.colaborador_id, arr);
  }

  for (const colab of colaboradores) {
    const lista = porColab.get(colab.id) || [];
    const contratada = Number(colab.horas_contratadas) || 0;
    const total = lista.reduce((acc, l) => acc + horasDecimal(l), 0);
    if (contratada > 0 && lista.some(l => l.tipo === 'trabalho') && total < contratada * 0.9) {
      problemas.push({ severity: 'aviso', codigo: 'abaixo_contratada', mensagem: `Abaixo da carga contratada (${formatHoras(total)} / ${formatHoras(contratada)}).`, colaborador_id: colab.id });
    }

    const folgas = new Set(lista.filter(l => l.tipo === 'folga').map(l => l.data));
    const porData = new Map();
    for (const l of lista) {
      if (l.tipo !== 'trabalho') continue;
      const arr = porData.get(l.data) || [];
      arr.push(l);
      porData.set(l.data, arr);
    }
    for (const l of lista) {
      if (!ePlantaoNoturno(l)) continue;
      const prox = somarDias(l.data, 1);
      const turnosProx = porData.get(prox) || [];
      if (folgas.has(prox) || turnosProx.length === 0) continue;
      const fim = minDe(l.hora_fim) + 1440;
      const proximoInicio = turnosProx
        .filter(m => m.hora_inicio)
        .map(m => minDe(m.hora_inicio) + 1440)
        .sort((a, b) => a - b)[0];
      if (proximoInicio == null || proximoInicio - fim < 660) {
        problemas.push({ severity: 'aviso', codigo: 'descanso_noturno', mensagem: `Plantão noturno em ${l.data} sem descanso de 11h antes do próximo turno.`, escala_id: l.id, colaborador_id: colab.id });
      }
    }

    const diasTrabalho = new Set(lista.filter(l => l.tipo === 'trabalho').map(l => l.data));
    if (lista.length > 0 && diasTrabalho.size >= 7) {
      problemas.push({ severity: 'aviso', codigo: 'sem_folga_semanal', mensagem: 'Sem folga semanal (7 dias com trabalho).', colaborador_id: colab.id });
    }
  }
  return problemas;
}

module.exports = {
  GRUPOS,
  NOMES_DIAS,
  NOMES_DIAS_EXT,
  nomeGrupo,
  horasMin,
  horasDecimal,
  formatHoras,
  diaSemana,
  nomeDia,
  segundaDe,
  semanaDe,
  validarRegra,
  validarAlertas,
};