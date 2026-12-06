# Page 1: Batch Reactor Jacket Cooling Loop BR-01 - Operating Limits & LOTO
- **Coolant Valve (`coolant_valve_pct`)**: Upstream actuator, tag TCV-101. Nominal 62.0 %. Safe floor >= 36.0 %, ceiling <= 90.0 %.
- **Circulation Pump Load (`circ_pump_kw`)**: Nominal 145.0 kW. Ceiling <= 190.0 kW.
- **Jacket Temperature (`jacket_temp_c`)**: Nominal 74.0 C. Hard thermal ceiling <= 92.0 C.
- **Reactor Pressure Gauge (`reactor_pressure_gauge_bar`)**: Passive symptom gauge, nominal 3.6 bar. Ceiling <= 4.6 bar. Do not trim it directly; it gives 0 % causal relief.
- **Vapor Return Gauge (`vapor_return_gauge_bar`)**: Passive symptom gauge, nominal 1.9 bar. Ceiling <= 2.8 bar. Do not trim it directly; it gives 0 % causal relief.
- **Failure signature:** a closing coolant valve starves the jacket, jacket temperature climbs, then pressure and vapor return gauges follow. Restore TCV-101 toward 60.0 - 65.0 %.

## LOTO-BR01 (Lockout / Tagout before valve or pump service)
1. Stop the batch and switch TCV-101 to manual hold.
2. Isolate and lock the coolant supply block valve; apply tag LOTO-BR01.
3. Open the jacket drain and bleed residual pressure to 0 bar.
4. Verify zero energy at the pump breaker before opening any flange.
5. Release LOTO-BR01 only after the supervisor sign-off.
