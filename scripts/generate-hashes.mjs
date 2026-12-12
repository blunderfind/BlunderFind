/**
 * Generates the SHA256SUMS.txt of a release's files (zip, installer, AppImage...), so that whoever downloads can
 * check that the file is the same one that was published.   Usage:  npm run hashes [folder]   (default: release)
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const pasta = process.argv[2] ?? 'release';
const EXTENSOES = /\.(zip|exe|msi|appimage|deb|dmg|7z|tar\.gz)$/i;

const linhas = readdirSync(pasta)
  .filter((nome) => EXTENSOES.test(nome) && statSync(join(pasta, nome)).isFile())
  .sort()
  .map((nome) => `${createHash('sha256').update(readFileSync(join(pasta, nome))).digest('hex')}  ${nome}`);

if (linhas.length === 0) {
  process.stdout.write(`Nenhum arquivo de versão em ${pasta}.\n`);
  process.exit(1);
}
writeFileSync(join(pasta, 'SHA256SUMS.txt'), `${linhas.join('\n')}\n`, 'utf8');
process.stdout.write(`${linhas.join('\n')}\n-> ${join(pasta, 'SHA256SUMS.txt')}\n`);
