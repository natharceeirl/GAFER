import { ClienteSinServicioSchema } from '@gafer/contracts';
import { clientesSinServicio } from './clientes-sin-servicio';

const HOY = '2026-12-25';

const fila = (parcial: Partial<Parameters<typeof clientesSinServicio>[0][number]>) => ({
  clienteId: '11111111-1111-4111-8111-111111111111',
  codigoCorto: 'KAPPA',
  razonSocial: 'Kappa Energía S.A.',
  ultimoServicio: null,
  alta: '2026-01-10',
  ...parcial,
});

describe('clientesSinServicio (spec §10.1: clientes sin servicio en 90+ días)', () => {
  it('cuenta desde el último servicio y, si nunca lo hubo, desde el alta (o la contratación)', () => {
    const r = clientesSinServicio(
      [
        fila({ codigoCorto: 'A', ultimoServicio: '2026-09-26' }),
        fila({ codigoCorto: 'B', ultimoServicio: '2026-09-27' }),
        fila({ codigoCorto: 'C', ultimoServicio: null, alta: '2026-08-01' }),
        fila({ codigoCorto: 'D', ultimoServicio: null, alta: '2026-12-01' }),
      ],
      HOY,
    );

    expect(r.map((c) => [c.codigoCorto, c.desde, c.dias])).toEqual([
      ['C', '2026-08-01', 146],
      ['A', '2026-09-26', 90],
    ]);
    r.forEach((c) => expect(ClienteSinServicioSchema.parse(c)).toEqual(c));
  });

  it('a igual cantidad de días ordena por código del cliente', () => {
    const r = clientesSinServicio([fila({ codigoCorto: 'Z', ultimoServicio: '2026-01-01' }), fila({ codigoCorto: 'M', ultimoServicio: '2026-01-01' })], HOY);
    expect(r.map((c) => c.codigoCorto)).toEqual(['M', 'Z']);
  });
});
