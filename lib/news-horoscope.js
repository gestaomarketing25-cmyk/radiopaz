import { dayKey, dbReady, getJSON, redis } from './redis.js';

export const horoscopePath = '/noticias/editoria/horoscopo';
export const moonSource = 'https://aa.usno.navy.mil/data/RS_OneDay';

const phases = {
  'New Moon': ['Lua nova', 'Experimente uma mudança pequena antes de assumir um compromisso maior.'],
  'Waxing Crescent': ['Lua crescente', 'Escolha um plano que ainda está começando e dê a ele um passo concreto.'],
  'First Quarter': ['Quarto crescente', 'Tome uma decisão que você vinha adiando e reveja o plano depois de testar.'],
  'Waxing Gibbous': ['Gibosa crescente', 'Ajuste os detalhes de algo encaminhado antes de mostrar o resultado.'],
  'Full Moon': ['Lua cheia', 'Observe o que ganhou importância nesta semana e coloque em palavras o que merece atenção.'],
  'Waning Gibbous': ['Gibosa minguante', 'Compartilhe o que aprendeu e encerre uma conversa que ficou pela metade.'],
  'Last Quarter': ['Quarto minguante', 'Faça uma revisão do que você assumiu e retire da agenda o que perdeu o sentido.'],
  'Waning Crescent': ['Lua minguante', 'Abra espaço na agenda e conclua uma tarefa pequena que vem tomando sua atenção.']
};

const signs = [
  ['aries', 'Áries', '♈', '21/03 a 20/04', 'Iniciativa',
    'Proponha algo a dois e escute a resposta antes de organizar tudo.',
    'Comece pela tarefa que destrava o trabalho de mais alguém.',
    'Dê um intervalo entre a vontade de comprar e a decisão.',
    'Deixe uma pausa entre atividades que exigem muita energia.'],
  ['touro', 'Touro', '♉', '21/04 a 20/05', 'Constância',
    'Um gesto de atenção pode dizer mais do que uma conversa longa.',
    'Reserve o período mais tranquilo do dia para a tarefa que exige paciência.',
    'Olhe primeiro para os gastos recorrentes que passam despercebidos.',
    'Inclua uma atividade simples que ajude você a mudar de ritmo.'],
  ['gemeos', 'Gêmeos', '♊', '21/05 a 20/06', 'Curiosidade',
    'Faça uma pergunta que abra conversa e dedique tempo para ouvir.',
    'Anote as ideias novas e escolha uma para levar adiante.',
    'Compare opções antes de aceitar uma oferta que parece urgente.',
    'Escolha um intervalo sem notificações para descansar a atenção.'],
  ['cancer', 'Câncer', '♋', '21/06 a 21/07', 'Acolhimento',
    'Diga o que você precisa sem esperar que a outra pessoa adivinhe.',
    'Combine o que você consegue entregar antes de assumir mais tarefas.',
    'Separe um gasto da casa que pode ser planejado com antecedência.',
    'Reserve um momento para uma rotina que traz sensação de conforto.'],
  ['leao', 'Leão', '♌', '22/07 a 22/08', 'Expressão',
    'Demonstre carinho de uma forma que faça sentido para quem recebe.',
    'Mostre o resultado do seu trabalho e reconheça quem ajudou.',
    'Escolha um limite para os gastos com lazer antes de sair.',
    'Faça algo criativo pelo prazer de experimentar.'],
  ['virgem', 'Virgem', '♍', '23/08 a 22/09', 'Organização',
    'Comece a conversa pelo que funcionou e só depois fale dos ajustes.',
    'Defina o que precisa estar pronto e onde basta uma primeira versão.',
    'Confira uma cobrança que vinha ficando para depois.',
    'Abra espaço para uma pausa que não dependa de terminar toda a lista.'],
  ['libra', 'Libra', '♎', '23/09 a 22/10', 'Conversa',
    'Diga sua preferência antes de tentar agradar a todo mundo.',
    'Em uma decisão em grupo, proponha um critério que todos possam avaliar.',
    'Alinhe despesas compartilhadas antes de fazer um novo combinado.',
    'Planeje um momento tranquilo sem precisar adaptar o horário de todos.'],
  ['escorpiao', 'Escorpião', '♏', '23/10 a 21/11', 'Clareza',
    'Cheque o que você entendeu da conversa antes de tirar conclusões.',
    'Identifique a pendência que mais pesa e divida-a em etapas.',
    'Traga para o papel um compromisso financeiro que precisa de atenção.',
    'Reserve um tempo sozinho para perceber o que merece sua energia.'],
  ['sagitario', 'Sagitário', '♐', '22/11 a 21/12', 'Descoberta',
    'Experimente um programa diferente com alguém que você quer conhecer melhor.',
    'Explore uma ideia nova sem perder de vista a entrega que já está combinada.',
    'Some os custos de um passeio antes de confirmar os planos.',
    'Quebre a rotina com uma caminhada ou um trajeto diferente.'],
  ['capricornio', 'Capricórnio', '♑', '22/12 a 20/01', 'Prioridades',
    'Reserve um tempo para conversar sem encaixar o encontro entre obrigações.',
    'Negocie o prazo a partir do tempo de trabalho que você realmente tem.',
    'Reveja uma meta e escolha um próximo passo que caiba no orçamento.',
    'Defina um horário para terminar o expediente e respeite essa pausa.'],
  ['aquario', 'Aquário', '♒', '21/01 a 19/02', 'Experimentação',
    'Divida uma ideia com alguém e deixe a conversa tomar outro rumo.',
    'Teste sua proposta em pequena escala para descobrir o que precisa ajustar.',
    'Veja se uma assinatura ou ferramenta ainda atende ao que você precisa.',
    'Diminua o volume de estímulos quando sentir a atenção fragmentada.'],
  ['peixes', 'Peixes', '♓', '20/02 a 20/03', 'Sensibilidade',
    'Fale do que você sente e combine de forma clara o que espera.',
    'Transforme uma inspiração em uma anotação que você consiga retomar.',
    'Separe generosidade de obrigação ao avaliar um gasto para outra pessoa.',
    'Escolha uma atividade calma para fazer a transição ao fim do dia.']
];

export const horoscopeSigns = signs.map(([id, name, , period]) => ({ id, name, period }));

const prompts = [
  ['Tempo de qualidade vale mais do que uma agenda cheia.', 'Escreva a prioridade antes de abrir as mensagens.', 'Revise uma despesa pequena que se repete.', 'Experimente uma pausa longe da tela.'],
  ['Se o assunto é delicado, prefira conversar com calma.', 'Separe o urgente do que pode esperar por uma resposta.', 'Anote o que já está comprometido para a semana.', 'Organize o começo do dia com um pouco de folga.'],
  ['Observe o que a outra pessoa pede diretamente.', 'Peça uma confirmação antes de mudar o combinado.', 'Confira se uma promoção cabe nos seus planos.', 'Diminua o ritmo ao passar de uma tarefa para outra.'],
  ['Um convite simples pode abrir espaço para a proximidade.', 'Mostre o que já está pronto e peça um retorno específico.', 'Defina um limite para o que pretende gastar no dia.', 'Escolha um momento do dia para sair do automático.'],
  ['Mostre apreço por um gesto que você percebeu.', 'Retome uma pendência breve antes de iniciar outra tarefa.', 'Compare o custo total, incluindo taxas e entrega.', 'Reserve um momento para algo que você faz por gosto.'],
  ['Deixe espaço para remarcar se o dia ficar apertado.', 'Confirme o próximo passo com quem divide a responsabilidade.', 'Confira o que vale guardar para uma prioridade maior.', 'Separe descanso de tempo gasto resolvendo pendências.'],
  ['Uma conversa franca pode ajudar a acertar expectativas.', 'Deixe anotado o que precisa retomar amanhã.', 'Reveja os compromissos dos próximos dias.', 'Escolha um horário para desacelerar.']
];

const colors = ['Azul', 'Verde', 'Dourado', 'Lilás', 'Coral', 'Branco', 'Rosa', 'Vinho', 'Turquesa', 'Laranja', 'Prata', 'Terracota', 'Índigo'];

export async function lunarPhase(day) {
  const cacheKey = 'news:horoscope:moon:' + day;
  const persistent = dbReady();
  const fromSource = async () => {
    const response = await fetch('https://aa.usno.navy.mil/api/rstt/oneday?date=' + day + '&coords=-15.45,-47.61&tz=-3', {
      signal: AbortSignal.timeout(4500), headers: { Accept: 'application/json' }
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const info = (await response.json()).properties?.data;
    const [year, month, date] = day.split('-').map(Number);
    if (info?.year !== year || info.month !== month || info.day !== date || !Object.hasOwn(phases, info.curphase)) {
      throw new Error('Fase lunar inválida');
    }
    return info.curphase;
  };

  try {
    if (!persistent) return await fromSource();
    const cached = await getJSON(cacheKey);
    if (cached) return Object.hasOwn(phases, cached) ? cached : null;
    if (!(await redis('SET', cacheKey + ':lock', '1', 'NX', 'EX', 15))) return null;
    try {
      const phase = await fromSource();
      await redis('SET', cacheKey, JSON.stringify(phase), 'EX', 7 * 86400);
      return phase;
    } catch (error) {
      await redis('SET', cacheKey, JSON.stringify('unavailable'), 'EX', 600);
      throw error;
    }
  } catch (error) {
    console.warn('Horóscopo, consulta lunar:', error.message);
    return null;
  }
}

export function horoscopeEdition(day, phase) {
  const serial = Math.floor(Date.parse(day + 'T00:00:00Z') / 864e5);
  const lunar = Object.hasOwn(phases, phase) ? phases[phase] : null;
  const cards = signs.map(([id, name, symbol, period, focus, ...advice], index) => ({
    id, name, symbol, period, focus,
    areas: advice.map((line, area) => line + ' ' + prompts[(serial + index + area * 2) % prompts.length][area]),
    color: colors[(serial + index * 3) % colors.length],
    number: (serial + index * 7) % 99 + 1
  }));
  return { day, lunar, cards };
}

export async function dailyHoroscope(now = new Date()) {
  const day = dayKey(now);
  return horoscopeEdition(day, await lunarPhase(day));
}
