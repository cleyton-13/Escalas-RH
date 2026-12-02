// Motor de regras espelhado no cliente (mesma lógica do servidor).
// Reprodução fiel do engine original do portal (engine-DCE7Rj54.js)

export const NOMES_DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function minutosDe(hora) {
  const [h, m] = String(hora).split(':').map(Number);
  return h * 60 + (m || 0);
}

export function horasMin(lanc) {
  if (lanc.tipo !== 'trabalho' || !lanc.hora_inicio || !lanc.hora_fim) return 0;
  let diff = minutosDe(lanc.hora_fim) - minutosDe(lanc.hora_inicio);
  if (diff <= 0) diff += 1440; // plantão noturno cruzando a meia-noite
  return Math.max(0, diff - (lanc.intervalo_min || 0));
}

export function horasDec(lanc) {
  return horasMin(lanc) / 60;
}

export function fmtHoras(v) {
  const negativo = v < 0 ? '-' : '';
  const abs = Math.abs(v);
  const h = Math.floor(abs);
  const m = Math.round((abs - h) * 60);
  return `${negativo}${h}h${String(m).padStart(2, '0')}`;
}

export function diaSemana(iso) {
  return new Date(iso + 'T00:00:00').getDay();
}

export function segundaDe(data) {
  const d = new Date(data);
  const dia = d.getDay();
  d.setDate(d.getDate() + (dia === 0 ? -6 : 1 - dia));
  d.setHours(0, 0, 0, 0);
  return d;
}

export function semanaDe(data) {
  const base = segundaDe(data);
  return Array.from({ length: 7 }).map((_, e) => {
    const d = new Date(base);
    d.setDate(base.getDate() + e);
    return {
      iso: d.toISOString().slice(0, 10),
      diaSemana: d.getDay(),
      label: `${NOMES_DIAS[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`,
    };
  });
}

export function somarDias(iso, n) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

export function eNoturno(lanc) {
  return lanc.tipo === 'trabalho' && lanc.hora_inicio && lanc.hora_fim && minutosDe(lanc.hora_fim) <= minutosDe(lanc.hora_inicio);
}

// Validações contra a regra do grupo (erros) + alertas por colaborador (avisos)
export function validarEscalas(lancamentos, regra, colaboradores = []) {
  const problemas = [];

  // --- regra ---
  if (regra) {
    const porChave = new Map();
    for (const l of lancamentos) {
      const chave = `${l.colaborador_id}|${l.data}`;
      porChave.set(chave, [...(porChave.get(chave) || []), l]);
    }
    for (const [, lista] of porChave) {
      const trabalhos = lista.filter(s => s.hora_inicio && s.hora_fim && s.tipo === 'trabalho')
        .sort((a, b) => String(a.hora_inicio).localeCompare(String(b.hora_inicio)));
      for (let i = 1; i < trabalhos.length; i++) {
        if (minutosDe(trabalhos[i].hora_inicio) < minutosDe(trabalhos[i - 1].hora_fim)) {
          problemas.push({ severity: 'erro', codigo: 'sobreposicao', mensagem: `Sobreposição de horários em ${trabalhos[i].data}.`, escala_id: trabalhos[i].id, colaborador_id: trabalhos[i].colaborador_id });
        }
      }
    }
    for (const l of lancamentos) {
      if (l.tipo !== 'trabalho') continue;
      if ((l.intervalo_min || 0) < regra.intervalo_min) {
        problemas.push({ severity: 'erro', codigo: 'intervalo', mensagem: `Intervalo mínimo de ${regra.intervalo_min}min não atingido em ${l.data}.`, escala_id: l.id, colaborador_id: l.colaborador_id });
      }
      if (regra.janela_inicio && l.hora_inicio && minutosDe(l.hora_inicio) < minutosDe(regra.janela_inicio)) {
        problemas.push({ severity: 'erro', codigo: 'janela_inicio', mensagem: `Início antes da janela permitida (${String(regra.janela_inicio).slice(0, 5)}).`, escala_id: l.id, colaborador_id: l.colaborador_id });
      }
      if (regra.janela_fim && l.hora_fim && minutosDe(l.hora_fim) > minutosDe(regra.janela_fim)) {
        problemas.push({ severity: 'erro', codigo: 'janela_fim', mensagem: `Fim após janela permitida (${String(regra.janela_fim).slice(0, 5)}).`, escala_id: l.id, colaborador_id: l.colaborador_id });
      }
      if (regra.limite_diario != null && horasDec(l) > regra.limite_diario + 1e-6) {
        problemas.push({ severity: 'erro', codigo: 'limite_diario', mensagem: `Excede limite diário de ${regra.limite_diario}h em ${l.data}.`, escala_id: l.id, colaborador_id: l.colaborador_id });
      }
      const diasBloqueados = regra.dias_bloqueados || [];
      const dia = diaSemana(l.data);
      if (diasBloqueados.includes(dia)) {
        problemas.push({ severity: 'erro', codigo: 'dia_bloqueado', mensagem: `Dia ${NOMES_DIAS[dia]} bloqueado pela regra (use tipo "curso" se aplicável).`, escala_id: l.id, colaborador_id: l.colaborador_id });
      }
      // Lançamento invertido (fim <= início) conta como plantão noturno; se não for intencional, avisa
      if (l.tipo === 'trabalho' && l.hora_inicio && l.hora_fim && minutosDe(l.hora_fim) <= minutosDe(l.hora_inicio) && !regra.janela_fim) {
        problemas.push({ severity: 'aviso', codigo: 'plantao_noturno', mensagem: `Plantão noturno detectado em ${l.data}.`, escala_id: l.id, colaborador_id: l.colaborador_id });
      }
    }
    const totais = new Map();
    for (const l of lancamentos) totais.set(l.colaborador_id, (totais.get(l.colaborador_id) || 0) + horasDec(l));
    for (const [colab, total] of totais) {
      if (total > regra.limite_semanal + 1e-6) {
        problemas.push({ severity: 'erro', codigo: 'limite_semanal', mensagem: `Excede ${regra.limite_semanal}h/semana (${fmtHoras(total)}).`, colaborador_id: colab });
      } else if (total >= regra.limite_semanal * 0.9) {
        problemas.push({ severity: 'aviso', codigo: 'limite_semanal_perto', mensagem: `Próximo do limite semanal (${fmtHoras(total)} / ${regra.limite_semanal}h).`, colaborador_id: colab });
      }
    }
  }

  // --- alertas por colaborador ---
  if (!colaboradores || colaboradores.length === 0) return problemas;
  const porColab = new Map();
  for (const l of lancamentos) porColab.set(l.colaborador_id, [...(porColab.get(l.colaborador_id) || []), l]);
  for (const colab of colaboradores) {
    const lista = porColab.get(colab.id) || [];
    const contratada = Number(colab.horas_contratadas) || 0;
    const total = lista.reduce((a, l) => a + horasDec(l), 0);
    if (contratada > 0 && lista.some(l => l.tipo === 'trabalho') && total < contratada * 0.9) {
      problemas.push({ severity: 'aviso', codigo: 'abaixo_contratada', mensagem: `Abaixo da carga contratada (${fmtHoras(total)} / ${fmtHoras(contratada)}).`, colaborador_id: colab.id });
    }
    const folgas = new Set(lista.filter(l => l.tipo === 'folga').map(l => l.data));
    const porData = new Map();
    for (const l of lista) {
      if (l.tipo !== 'trabalho') continue;
      porData.set(l.data, [...(porData.get(l.data) || []), l]);
    }
    for (const l of lista) {
      if (!eNoturno(l)) continue;
      const prox = somarDias(l.data, 1);
      const turnos = porData.get(prox) || [];
      if (folgas.has(prox) || turnos.length === 0) continue;
      const fim = minutosDe(l.hora_fim) + 1440;
      const inicioProx = turnos.filter(m => m.hora_inicio).map(m => minutosDe(m.hora_inicio) + 1440).sort((a, b) => a - b)[0];
      if (inicioProx == null || inicioProx - fim < 660) {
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