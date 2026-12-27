import { contextBridge, ipcRenderer } from 'electron';
import type { BlunderFindApi } from '../shared/api';

const api: BlunderFindApi = {
  list: () => ipcRenderer.invoke('listar'),
  detail: (id) => ipcRenderer.invoke('detalhe', id),
  continueLine: (fen, uci) => ipcRenderer.invoke('sequencia:continuar', fen, uci),
  engineLine: (fen, uci) => ipcRenderer.invoke('sequencia:linha', fen, uci),
  importarArquivos: () => ipcRenderer.invoke('importar-arquivos'),
  importarPasta: () => ipcRenderer.invoke('importar-pasta'),
  importText: (texto, asStudy) => ipcRenderer.invoke('importar-texto', texto, asStudy),
  setStudy: (id, on) => ipcRenderer.invoke('partida:estudo', id, on),
  deleteGame: (id) => ipcRenderer.invoke('partida:excluir', id),
  exportGame: (id) => ipcRenderer.invoke('partida:exportar', id),
  exportAllPgn: () => ipcRenderer.invoke('partidas:exportar-pgn'),
  editGame: (id, edits) => ipcRenderer.invoke('partida:editar', id, edits),
  prepareImport: (origem) => ipcRenderer.invoke('importar:preparar', origem),
  confirmarImportacao: (filtro, asStudy) => ipcRenderer.invoke('importar:confirmar', filtro, asStudy),
  cancelarImportacao: () => ipcRenderer.invoke('importar:cancelar'),
  examples: {
    carregar: () => ipcRenderer.invoke('exemplos:carregar'),
  },
  aoAtualizarBiblioteca: (ouvinte) => void ipcRenderer.on('biblioteca:atualizando', (_e, p) => ouvinte(p)),
  aoProgressoImportacao: (ouvinte) => void ipcRenderer.on('importar:progresso', (_e, p) => ouvinte(p)),
  manual: {
    open: () => ipcRenderer.invoke('manual:abrir'),
    openUserManual: () => ipcRenderer.invoke('manual:usuario'),
  },
  about: {
    version: () => ipcRenderer.invoke('sobre:versao'),
    checkUpdate: () => ipcRenderer.invoke('sobre:procurar'),
    openLink: (key) => ipcRenderer.invoke('sobre:abrir', key),
  },
  profiles: {
    state: () => ipcRenderer.invoke('perfis:estado'),
    create: (name) => ipcRenderer.invoke('perfis:criar', name),
    switchTo: (id) => ipcRenderer.invoke('perfis:trocar', id),
    rename: (id, name) => ipcRenderer.invoke('perfis:renomear', id, name),
    remove: (id) => ipcRenderer.invoke('perfis:apagar', id),
  },
  profile: {
    games: () => ipcRenderer.invoke('perfil:partidas'),
    compare: (id) => ipcRenderer.invoke('perfil:comparar', id),
    onProgress: (listener) => void ipcRenderer.on('perfil:progresso', (_e, p) => listener(p)),
  },
  seeable: {
    search: (games, rating) => ipcRenderer.invoke('vistos:procurar', games, rating),
    saved: () => ipcRenderer.invoke('vistos:guardados'),
    onProgress: (listener) => void ipcRenderer.on('vistos:progresso', (_e, p) => listener(p)),
  },
  annotations: {
    tags: () => ipcRenderer.invoke('anotacoes:etiquetas'),
    save: (id, parcial) => ipcRenderer.invoke('anotacoes:salvar', id, parcial),
  },
  chesslog: {
    importar: () => ipcRenderer.invoke('chesslog:importar'),
  },
  extras: {
    importarRelogios: (args) => ipcRenderer.invoke('complementos:relogios', args),
  },
  portability: {
    exportar: (args) => ipcRenderer.invoke('portabilidade:exportar', args),
    restaurar: (args) => ipcRenderer.invoke('portabilidade:restaurar', args),
  },
  report: {
    pdf: (args) => ipcRenderer.invoke('relatorio:pdf', args),
  },
  window: {
    zoom: (delta) => ipcRenderer.send('janela:zoom', delta),
  },
  config: {
    get: () => ipcRenderer.invoke('config:obter'),
    save: (parcial) => ipcRenderer.invoke('config:salvar', parcial),
  },
  analysis: {
    iniciar: (ids) => ipcRenderer.invoke('analise:iniciar', ids),
    cancel: () => ipcRenderer.invoke('analise:cancelar'),
    state: () => ipcRenderer.invoke('analise:estado'),
    aoMudar: (ouvinte) => void ipcRenderer.on('analise:estado', (_e, estado) => ouvinte(estado)),
    aoConcluir: (ouvinte) => void ipcRenderer.on('analise:concluida', (_e, id) => ouvinte(id)),
    deepen: (id, depth) => ipcRenderer.invoke('analise:aprofundar', id, depth),
    cancelDeep: () => ipcRenderer.invoke('analise:cancelar-profundo'),
    onDeepProgress: (listener) => void ipcRenderer.on('analise:profundo', (_e, p) => listener(p)),
  },
  game: {
    iniciar: (opcoes) => ipcRenderer.invoke('jogo:iniciar', opcoes),
    lanceDoMotor: (entrada) => ipcRenderer.invoke('jogo:lance-motor', entrada),
    finish: () => ipcRenderer.invoke('jogo:encerrar'),
    save: (entrada) => ipcRenderer.invoke('jogo:salvar', entrada),
  },
  engines: {
    list: () => ipcRenderer.invoke('motores:listar'),
    escolherPasta: () => ipcRenderer.invoke('motores:escolher-pasta'),
    procurarDeNovo: () => ipcRenderer.invoke('motores:procurar-de-novo'),
    add: () => ipcRenderer.invoke('motores:adicionar'),
    testar: (id) => ipcRenderer.invoke('motores:testar', id),
    remove: (id) => ipcRenderer.invoke('motores:remover', id),
  },
};

contextBridge.exposeInMainWorld('api', api);
