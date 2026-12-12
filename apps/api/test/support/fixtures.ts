import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { http } from './app.js';

let sequence = 0;

export function newPerson(overrides: Record<string, string> = {}) {
  sequence += 1;
  return {
    dni: String(30_000_000 + sequence),
    firstName: 'Ana',
    lastName: 'Perez',
    birthDate: '1990-05-17',
    email: `ana${sequence}@example.test`,
    password: 'test-only-password',
    ...overrides,
  };
}

export async function registerUser(
  app: INestApplication<App>,
): Promise<{ token: string; userId: string; email: string }> {
  const person = newPerson();
  const response = await http(app)
    .post('/auth/register')
    .send(person)
    .expect(201);
  return {
    token: response.body.token,
    userId: response.body.user.id,
    email: person.email,
  };
}
