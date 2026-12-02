/**
 * Crea una cuenta de NovaTasks desde el servidor. La web no tiene registro:
 * Nova usa la suscripción de Claude de este equipo, así que solo el dueño da de alta cuentas.
 *
 *   npm run create-user -- --name "Nombre" --email correo@ejemplo.com
 *
 * La contraseña se pide por la terminal sin mostrarla.
 */
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline';
import { LIMITS } from '../shared/types';
import { createUser } from './auth';

const { values } = parseArgs({ options: { name: { type: 'string' }, email: { type: 'string' } } });
const name = values.name?.trim();
const email = values.email?.trim();
if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Uso: npm run create-user -- --name "Nombre" --email correo@ejemplo.com');
  process.exit(1);
}

// Una sola interfaz para las dos preguntas; lo que se escribe no se muestra.
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
let muted = false;
out._writeToOutput = (s) => {
  if (!muted) out.output.write(s);
};
const lines = rl[Symbol.asyncIterator]();
async function askHidden(question: string): Promise<string> {
  muted = false;
  process.stdout.write(question);
  muted = true;
  const { value } = await lines.next();
  muted = false;
  process.stdout.write('\n');
  return value ?? '';
}

const password = await askHidden('Contraseña: ');
if (password.length < LIMITS.passwordMin || password.length > LIMITS.passwordMax) {
  console.error(`La contraseña necesita entre ${LIMITS.passwordMin} y ${LIMITS.passwordMax} caracteres.`);
  process.exit(1);
}
if ((await askHidden('Repite la contraseña: ')) !== password) {
  console.error('Las contraseñas no coinciden.');
  process.exit(1);
}
rl.close();

try {
  const user = await createUser({ name: name.slice(0, LIMITS.name), email, password });
  console.info(`Cuenta creada: ${user.name} <${user.email}> (id ${user.id})`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
