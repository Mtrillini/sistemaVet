-- =====================================================================
--  Datos iniciales y de EJEMPLO. Borrá las veterinarias/visitas demo
--  cuando empieces a cargar datos reales.
-- =====================================================================
SET NAMES utf8mb4;
USE vetvisitas;

-- Usuario inicial: admin@vetvisitas.local / admin123  (¡cambiala al entrar!)
INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES
('Administrador', 'admin@vetvisitas.local', '$2y$10$XX6dnvIXEVdEeC7aG0oVMu2VrXoIdQwVha58IAKtNTlOLt9BnGzyW', 'admin');

INSERT INTO zonas (nombre, color) VALUES
('Norte', '#2563eb'),
('Sur',   '#dc2626'),
('Este',  '#16a34a'),
('Oeste', '#d97706'),
('CABA',  '#7c3aed');

-- ---------------------------------------------------------------------
-- Catálogo de EJEMPLO. Los nombres comerciales son ficticios y la
-- información es orientativa: reemplazala por la del prospecto oficial
-- de cada producto que represente el laboratorio.
-- ---------------------------------------------------------------------
INSERT INTO drogas (nombre_comercial, principio_activo, laboratorio, categoria, especies, presentacion, via, indicaciones, dosis, contraindicaciones, efectos_adversos, periodo_retiro, argumentos_venta, competidores, precio_referencia) VALUES
('ParaStop Plus (ejemplo)', 'Fipronil + (S)-metopreno', 'Laboratorio Demo', 'Antiparasitario externo', 'Perros y gatos', 'Pipetas por rango de peso', 'Tópica (spot-on)',
 'Tratamiento y prevención de pulgas y garrapatas. Interrumpe el ciclo de la pulga.',
 'Una pipeta según peso, cada 4 semanas. Verificar en prospecto.',
 'No usar en conejos. Cachorros de menos de 8 semanas.',
 'Irritación local transitoria, hipersalivación si se lame.',
 NULL,
 'Doble acción adulticida + regulador de crecimiento. Ideal para planes preventivos mensuales con el cliente.',
 'Frontline Plus, Pipetas genéricas', 8500),
('AmoxiClav Vet (ejemplo)', 'Amoxicilina + ácido clavulánico', 'Laboratorio Demo', 'Antibiótico', 'Perros y gatos', 'Comprimidos palatables 50/250/500 mg', 'Oral',
 'Infecciones de piel, tracto urinario, respiratorias y de tejidos blandos por gérmenes sensibles.',
 'Según peso, cada 12 h. Verificar en prospecto.',
 'Hipersensibilidad a penicilinas. No usar en conejos, cobayos, hámsters.',
 'Trastornos gastrointestinales leves.',
 NULL,
 'Comprimido palatable: mejor adherencia al tratamiento. Fraccionable.',
 'Synulox', 12000),
('MeloxiVet (ejemplo)', 'Meloxicam', 'Laboratorio Demo', 'Antiinflamatorio (AINE)', 'Perros, gatos, bovinos', 'Suspensión oral 1,5 mg/ml · Inyectable 20 mg/ml', 'Oral / Inyectable',
 'Dolor e inflamación en trastornos musculoesqueléticos agudos y crónicos. Dolor postoperatorio.',
 'Dosis de carga y mantenimiento según especie y peso. Verificar en prospecto.',
 'Animales gestantes o en lactancia, con trastornos gastrointestinales, renales o hepáticos.',
 'Vómitos, diarrea, inapetencia.',
 'Bovinos: consultar prospecto.',
 'Jeringa dosificadora por peso. Una toma diaria.',
 'Metacam', 9800),
('IverPour (ejemplo)', 'Ivermectina 0,5%', 'Laboratorio Demo', 'Antiparasitario interno/externo', 'Bovinos', 'Frasco 1 L / 5 L', 'Pour-on',
 'Control de parásitos gastrointestinales, pulmonares, piojos y sarna.',
 '1 ml cada 10 kg de peso vivo. Verificar en prospecto.',
 'No usar en perros (especialmente razas sensibles como Collie). No usar en vacas lecheras en producción.',
 'Raros a dosis indicadas.',
 'Carne: según prospecto. Leche: no usar en producción.',
 'Fácil aplicación sin manga ni jeringa. Amplio espectro.',
 'Ivomec Pour-on', 45000),
('DermaCalm Shampoo (ejemplo)', 'Clorhexidina 2% + Miconazol 2%', 'Laboratorio Demo', 'Dermatológico', 'Perros y gatos', 'Frasco 250 ml', 'Tópica',
 'Dermatitis seborreica, pioderma superficial, Malassezia.',
 'Baños 2 veces por semana, dejar actuar 10 minutos.',
 'Hipersensibilidad a los componentes.',
 'Irritación ocular si entra en contacto.',
 NULL,
 'Antibacteriano + antifúngico en un solo producto. Ideal para venta en mostrador.',
 'Malaseb', 7200);

-- ---------------------------------------------------------------------
-- Veterinarias DEMO (ficticias, coordenadas en CABA, Argentina)
-- ---------------------------------------------------------------------
INSERT INTO veterinarias (nombre, direccion, localidad, telefono, lat, lng, zona_id, tipo, categoria, estado, frecuencia_dias, contacto_nombre, contacto_cargo, usuario_id, notas) VALUES
('Veterinaria Demo Belgrano', 'Av. Cabildo 2000', 'Belgrano', '011 4000-0001', -34.5600000, -58.4580000, 1, 'pequenos', 'A', 'activo', 15, 'Dra. Laura Pérez', 'Directora', 1, 'Ficha de ejemplo.'),
('Clínica Demo Barracas', 'Av. Montes de Oca 900', 'Barracas', '011 4000-0002', -34.6400000, -58.3800000, 2, 'mixta', 'B', 'prospecto', 30, 'Dr. Martín Gómez', 'Veterinario', 1, 'Ficha de ejemplo.'),
('Hospital Demo Flores', 'Av. Rivadavia 7000', 'Flores', '011 4000-0003', -34.6290000, -58.4630000, 4, 'hospital', 'A', 'activo', 15, 'Dra. Sofía Ruiz', 'Jefa de compras', 1, 'Ficha de ejemplo.');

-- Visitas DEMO: una realizada hace 8 días (dispara la alerta de seguimiento),
-- una programada para mañana (dispara la alerta de agenda).
INSERT INTO visitas (veterinaria_id, usuario_id, fecha, estado, tipo, objetivo, atendido_por, resultado, interes, comentarios, objeciones, proximo_paso, fecha_seguimiento) VALUES
(1, 1, DATE_SUB(NOW(), INTERVAL 8 DAY), 'realizada', 'presencial', 'Presentar ParaStop Plus', 'Dra. Laura Pérez', 'lo_pensara', 4, 'Le interesó el plan mensual. Pidió precio por caja.', 'Precio', 'Enviar lista de precios', DATE_SUB(CURDATE(), INTERVAL 1 DAY)),
(2, 1, DATE_ADD(DATE_ADD(CURDATE(), INTERVAL 1 DAY), INTERVAL 10 HOUR), 'programada', 'presencial', 'Primera visita: presentación del laboratorio', NULL, NULL, NULL, NULL, NULL, NULL, NULL),
(3, 1, DATE_ADD(DATE_ADD(CURDATE(), INTERVAL 1 DAY), INTERVAL 12 HOUR), 'programada', 'presencial', 'Llevar muestras de MeloxiVet', NULL, NULL, NULL, NULL, NULL, NULL, NULL);

INSERT INTO visita_drogas (visita_id, droga_id, accion, cantidad, comentario) VALUES
(1, 1, 'propuesta', NULL, 'Plan mensual para clientes'),
(1, 5, 'muestra', 2, NULL);
