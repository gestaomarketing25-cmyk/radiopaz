export const categories = Object.freeze(Object.assign(Object.create(null), {
  politica: 'Política', economia: 'Economia', esportes: 'Esportes', policial: 'Policial',
  tempo: 'Tempo', cultura: 'Cultura', saude: 'Saúde', educacao: 'Educação',
  comunidade: 'Comunidade', transito: 'Trânsito', brasil: 'Brasil', outras: 'Outras'
}));

export const normalize = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const slugify = (value) => normalize(value).replace(/ /g, '-').slice(0, 100).replace(/-$/, '');
