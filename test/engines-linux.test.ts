import { describe, expect, it } from 'vitest';
import { nativeHeader, canBeEngine } from '../src/core/engines';

const ELF = new Uint8Array([0x7f, 0x45, 0x4c, 0x46]);
const TEXTO = new Uint8Array([0x23, 0x21, 0x2f, 0x62]); // "#!/b"
const GRANDE = 5 * 1024 * 1024;

describe('cabeçalho de programa nativo', () => {
  it('reconhece ELF (Linux) e Mach-O (macOS); texto e arquivo curto não', () => {
    expect(nativeHeader(ELF)).toBe(true);
    expect(nativeHeader(new Uint8Array([0xcf, 0xfa, 0xed, 0xfe]))).toBe(true);
    expect(nativeHeader(TEXTO)).toBe(false);
    expect(nativeHeader(new Uint8Array(0))).toBe(false);
  });
});

describe('o que pode ser uma engine', () => {
  it('Windows: só .exe grande e que não seja instalador', () => {
    const nada = () => new Uint8Array(0);
    expect(canBeEngine('stockfish.exe', GRANDE, 0, nada, 'win32')).toBe(true);
    expect(canBeEngine('Stockfish.EXE', GRANDE, 0, nada, 'win32')).toBe(true);
    expect(canBeEngine('unins000.exe', GRANDE, 0, nada, 'win32')).toBe(false);
    expect(canBeEngine('pequeno.exe', 1000, 0, nada, 'win32')).toBe(false);
    expect(canBeEngine('stockfish-linux-x86-64-universal', GRANDE, 0o755, () => ELF, 'win32')).toBe(false);
  });

  it('Linux: programa ELF com permissão de execução, sem extensão', () => {
    expect(canBeEngine('stockfish-linux-x86-64-universal', GRANDE, 0o775, () => ELF, 'linux')).toBe(true);
    expect(canBeEngine('Lc0-0.32.0', GRANDE, 0o775, () => ELF, 'linux')).toBe(true);
    expect(canBeEngine('patricia_4_v2', 1_330_608, 0o775, () => ELF, 'linux')).toBe(true);
  });

  it('Linux: sem permissão de execução, biblioteca, script e arquivo pequeno ficam de fora', () => {
    expect(canBeEngine('stockfish', GRANDE, 0o664, () => ELF, 'linux')).toBe(false); // without the x
    expect(canBeEngine('liblc0_lib.so', GRANDE, 0o775, () => ELF, 'linux')).toBe(false);
    expect(canBeEngine('libfoo.so.1.2', GRANDE, 0o775, () => ELF, 'linux')).toBe(false);
    expect(canBeEngine('install_openSUSE_lc0.sh', GRANDE, 0o775, () => TEXTO, 'linux')).toBe(false);
    expect(canBeEngine('pequeno', 1000, 0o775, () => ELF, 'linux')).toBe(false);
    expect(canBeEngine('maia-1500.pb.gz', GRANDE, 0o644, () => ELF, 'linux')).toBe(false);
  });
});
