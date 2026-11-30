-- =====================================================================
--  VetVisitas · Sistema de seguimiento para visitadores de veterinarias
--  Esquema MySQL 5.7+ / MariaDB 10.3+  (utf8mb4)
-- =====================================================================

SET NAMES utf8mb4;
CREATE DATABASE IF NOT EXISTS vetvisitas CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE vetvisitas;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS visita_drogas, visitas, veterinarias, drogas, zonas, usuarios;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- Usuarios (visitadores y administradores)
-- ---------------------------------------------------------------------
CREATE TABLE usuarios (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre        VARCHAR(120) NOT NULL,
  email         VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  rol           ENUM('admin','visitador') NOT NULL DEFAULT 'visitador',
  activo        TINYINT(1) NOT NULL DEFAULT 1,
  creado_en     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Zonas (Norte, Sur, Este, Oeste... se pueden agregar más)
-- ---------------------------------------------------------------------
CREATE TABLE zonas (
  id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(60) NOT NULL UNIQUE,
  color  VARCHAR(7)  NOT NULL DEFAULT '#3b82f6'
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Veterinarias (la "ficha de localidad")
-- ---------------------------------------------------------------------
CREATE TABLE veterinarias (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  place_id         VARCHAR(255) NULL UNIQUE,          -- ID de Google Places (si vino del mapa)
  nombre           VARCHAR(200) NOT NULL,
  direccion        VARCHAR(255) NULL,
  localidad        VARCHAR(120) NULL,
  telefono         VARCHAR(60)  NULL,
  whatsapp         VARCHAR(60)  NULL,
  email            VARCHAR(160) NULL,
  web              VARCHAR(255) NULL,
  google_url       VARCHAR(255) NULL,
  lat              DECIMAL(10,7) NULL,
  lng              DECIMAL(10,7) NULL,
  rating           DECIMAL(2,1)  NULL,
  cant_resenas     INT UNSIGNED  NULL,
  horarios         TEXT NULL,                          -- texto plano, una línea por día
  zona_id          INT UNSIGNED NULL,
  -- Segmentación comercial
  tipo             ENUM('pequenos','grandes','mixta','hospital','petshop','otro') NOT NULL DEFAULT 'pequenos',
  categoria        ENUM('A','B','C') NOT NULL DEFAULT 'B',     -- potencial: A alto, C bajo
  estado           ENUM('prospecto','activo','inactivo','perdido') NOT NULL DEFAULT 'prospecto',
  frecuencia_dias  SMALLINT UNSIGNED NOT NULL DEFAULT 30,      -- cada cuántos días hay que visitarla
  mejor_horario    VARCHAR(120) NULL,                          -- "martes y jueves a la mañana"
  -- Contacto principal
  contacto_nombre  VARCHAR(120) NULL,
  contacto_cargo   VARCHAR(80)  NULL,
  contacto_tel     VARCHAR(60)  NULL,
  contacto_email   VARCHAR(160) NULL,
  cant_veterinarios TINYINT UNSIGNED NULL,
  distribuidor     VARCHAR(120) NULL,                          -- a quién le compra
  notas            TEXT NULL,
  usuario_id       INT UNSIGNED NULL,                          -- visitador asignado
  creado_en        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_vet_zona    FOREIGN KEY (zona_id)    REFERENCES zonas(id)    ON DELETE SET NULL,
  CONSTRAINT fk_vet_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL,
  INDEX idx_vet_zona (zona_id),
  INDEX idx_vet_estado (estado)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Catálogo de drogas / productos a ofrecer
-- ---------------------------------------------------------------------
CREATE TABLE drogas (
  id                 INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre_comercial   VARCHAR(150) NOT NULL,
  principio_activo   VARCHAR(200) NOT NULL,
  laboratorio        VARCHAR(120) NULL,
  categoria          VARCHAR(80)  NULL,          -- Antiparasitario, Antibiótico, AINE...
  especies           VARCHAR(150) NULL,          -- Perros, gatos, bovinos...
  presentacion       VARCHAR(200) NULL,
  via                VARCHAR(80)  NULL,          -- oral, inyectable, pour-on...
  indicaciones       TEXT NULL,
  dosis              TEXT NULL,
  contraindicaciones TEXT NULL,
  efectos_adversos   TEXT NULL,
  periodo_retiro     VARCHAR(150) NULL,          -- grandes animales
  argumentos_venta   TEXT NULL,                  -- qué decir al ofrecerla
  competidores       VARCHAR(255) NULL,          -- productos de la competencia
  precio_referencia  DECIMAL(12,2) NULL,
  ficha_url          VARCHAR(255) NULL,          -- link al prospecto / PDF
  activo             TINYINT(1) NOT NULL DEFAULT 1,
  creado_en          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Visitas (programadas = agenda; realizadas = historial)
-- ---------------------------------------------------------------------
CREATE TABLE visitas (
  id                   INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  veterinaria_id       INT UNSIGNED NOT NULL,
  usuario_id           INT UNSIGNED NULL,
  fecha                DATETIME NOT NULL,
  estado               ENUM('programada','realizada','no_realizada','cancelada') NOT NULL DEFAULT 'programada',
  tipo                 ENUM('presencial','telefonica','whatsapp','email','videollamada') NOT NULL DEFAULT 'presencial',
  objetivo             VARCHAR(255) NULL,                     -- qué quiero lograr en esta visita
  -- Resultado de la visita
  motivo_no_realizada  VARCHAR(255) NULL,                     -- cerrado, no atendió, sin turno...
  atendido_por         VARCHAR(120) NULL,
  cargo_atendido       VARCHAR(80)  NULL,
  duracion_min         SMALLINT UNSIGNED NULL,
  resultado            ENUM('acepto','no_acepto','lo_pensara','sin_propuesta') NULL,
  interes              TINYINT UNSIGNED NULL,                 -- 1 a 5
  comentarios          TEXT NULL,
  objeciones           TEXT NULL,                             -- precio, ya usa otro, stock...
  competencia          VARCHAR(255) NULL,                     -- productos de la competencia que usa
  muestras_entregadas  VARCHAR(255) NULL,
  material_entregado   VARCHAR(255) NULL,                     -- folletos, vademécum, merchandising
  pedido_realizado     TINYINT(1) NOT NULL DEFAULT 0,
  monto_pedido         DECIMAL(12,2) NULL,
  proximo_paso         VARCHAR(255) NULL,
  fecha_seguimiento    DATE NULL,                             -- cuándo volver / llamar
  seguimiento_resuelto TINYINT(1) NOT NULL DEFAULT 0,         -- apaga la alerta de "¿qué pasó?"
  creado_en            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_visita_vet     FOREIGN KEY (veterinaria_id) REFERENCES veterinarias(id) ON DELETE CASCADE,
  CONSTRAINT fk_visita_usuario FOREIGN KEY (usuario_id)     REFERENCES usuarios(id)     ON DELETE SET NULL,
  INDEX idx_visita_fecha (fecha),
  INDEX idx_visita_estado (estado)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Qué drogas se trataron en cada visita y qué pasó con cada una
-- ---------------------------------------------------------------------
CREATE TABLE visita_drogas (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  visita_id  INT UNSIGNED NOT NULL,
  droga_id   INT UNSIGNED NOT NULL,
  accion     ENUM('presentada','propuesta','aceptada','rechazada','muestra') NOT NULL DEFAULT 'presentada',
  cantidad   SMALLINT UNSIGNED NULL,
  comentario VARCHAR(255) NULL,
  CONSTRAINT fk_vd_visita FOREIGN KEY (visita_id) REFERENCES visitas(id) ON DELETE CASCADE,
  CONSTRAINT fk_vd_droga  FOREIGN KEY (droga_id)  REFERENCES drogas(id)  ON DELETE CASCADE
) ENGINE=InnoDB;
