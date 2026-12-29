import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { bearer } from '../setup/auth';
import { createTenant, createUser } from '../setup/factories';

const app = createApp();

describe("a student's nationality, regime and State placement", () => {
  it('are kept when the student is created, edited and cleared, and the regime is checked', async () => {
    const tenant = await createTenant();
    const user = await createUser('secretary');
    const token = bearer({
      id: user.id,
      role: 'secretary',
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    const body = {
      subSchoolId: tenant.subSchoolId,
      firstName: 'Grace',
      lastName: 'Mukendi',
      gender: 'female',
      dateOfBirth: '2012-03-12',
      enrollmentDate: '2025-09-01',
    };

    const made = await request(app)
      .post('/api/students')
      .set('Authorization', token)
      .send({ ...body, nationality: 'Congolaise', regime: 'boarding', stateAssigned: true });
    expect(made.status).toBe(201);
    expect(made.body.data).toMatchObject({
      nationality: 'Congolaise',
      regime: 'boarding',
      stateAssigned: true,
    });

    const patch = (change: object) =>
      request(app)
        .patch(`/api/students/${made.body.data.id}`)
        .query({ subSchoolId: tenant.subSchoolId })
        .set('Authorization', token)
        .send(change);

    expect((await patch({ regime: 'day' })).body.data.regime).toBe('day');
    const cleared = await patch({ regime: null, stateAssigned: null, nationality: null });
    expect(cleared.body.data).toMatchObject({
      regime: null,
      stateAssigned: null,
      nationality: null,
    });

    const wrong = await request(app)
      .post('/api/students')
      .set('Authorization', token)
      .send({ ...body, regime: 'weekly' });
    expect(wrong.status).toBe(400);
  });
});
