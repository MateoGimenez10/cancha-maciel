import { describe,expect,it } from 'vitest';
import { countdown,endLabel,expiresAt,HOURS,isElapsed,localDay,normalizePhone,refundEligible,shiftDay } from '../src/lib/domain';
describe('horarios de Argentina',()=>{
  it('ofrece nueve turnos y el último termina al día siguiente',()=>{expect(HOURS).toEqual([15,16,17,18,19,20,21,22,23]);expect(endLabel(23)).toBe('00:00 (+1 día)');});
  it.each(['2026-12-04T01:00:00Z','2026-12-03T23:59:59-03:00'])('conserva la fecha local cerca de medianoche: %s',time=>expect(localDay(new Date(time))).toBe('2026-12-03'));
  it('cambia de mes y año',()=>{expect(shiftDay('2026-12-31',1)).toBe('2027-01-01');});
  it.each([0,1,60])('marca X desde el instante exacto de inicio +%s segundos',seconds=>{const start='2026-12-03T15:00:00-03:00';expect(isElapsed(start,Date.parse(start)+seconds*1000)).toBe(true);});
  it('mantiene disponible un turno un instante antes',()=>{const start='2026-12-03T15:00:00-03:00';expect(isElapsed(start,Date.parse(start)-1)).toBe(false);});
  it('limita el plazo a 15 minutos o al inicio del turno',()=>{expect(expiresAt(0,8*60_000)).toBe(8*60_000);expect(expiresAt(0,90*60_000)).toBe(15*60_000);});
  it.each([[61,true],[60,true],[59,false]])('cancelar con %i minutos: devolución %s',(minutes,expected)=>expect(refundEligible(0,minutes*60_000)).toBe(expected));
  it('no muestra contadores negativos',()=>expect(countdown('2026-12-03T15:00:00Z',Date.parse('2026-12-03T16:00:00Z'))).toBe('00:00'));
});
describe('teléfonos argentinos',()=>{
  it.each(['341 555 1234','0341 5551234','0341 15 5551234','+54 341 5551234','+54 9 341 5551234','0054 9 341 5551234'])('normaliza %s',phone=>expect(normalizePhone(phone)).toBe('+5493415551234'));
  it('acepta 011 15 y código de área de cuatro dígitos',()=>{expect(normalizePhone('011 15 5555 1234')).toBe('+5491155551234');expect(normalizePhone('03476 15 551234')).toBe('+5493476551234');});
  it.each(['123','+1 234 567 8901','texto','0000000000'])('rechaza %s',phone=>expect(()=>normalizePhone(phone)).toThrow());
});

