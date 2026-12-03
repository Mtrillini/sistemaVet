<?php
/**
 * Datos de ejemplo que se cargan solos una única vez (local y hosting).
 * Cada ejemplo deja una marca en la tabla `ajustes`; si después se borra
 * desde el sistema, no se vuelve a cargar.
 */
declare(strict_types=1);

function seed_ejemplos(): void {
    if (!empty($_SESSION['ejemplos_ok'])) return;
    try {
        $pdo = db();
        $marca = 'ejemplo_droga_meloxicam';
        $st = $pdo->prepare("SELECT COUNT(*) FROM ajustes WHERE clave = ?");
        $st->execute([$marca]);
        if (!$st->fetchColumn()) {
            $droga = EJEMPLO_DROGA_MELOXICAM;
            $st = $pdo->prepare("SELECT COUNT(*) FROM drogas WHERE nombre_comercial = ?");
            $st->execute([$droga['nombre_comercial']]);
            if (!$st->fetchColumn()) {
                $cols = array_keys($droga);
                $pdo->prepare('INSERT INTO drogas (' . implode(',', $cols) . ') VALUES (' .
                    implode(',', array_fill(0, count($cols), '?')) . ')')
                    ->execute(array_values($droga));
            }
            $pdo->prepare("INSERT IGNORE INTO ajustes (clave, valor) VALUES (?, '1')")->execute([$marca]);
        }
        $_SESSION['ejemplos_ok'] = 1;
    } catch (Throwable $ex) {
        error_log('seed_ejemplos: ' . $ex->getMessage());
    }
}

// Ejemplo orientativo: los datos son de referencia, verificar con el prospecto aprobado.
const EJEMPLO_DROGA_MELOXICAM = [
        'nombre_comercial' => 'Meloxicam suspensión oral (EJEMPLO ORIENTATIVO)',
        'principio_activo' => 'Meloxicam 1,5 mg/ml (perros) · 0,5 mg/ml (gatos)',
        'laboratorio' => 'Referencia: Metacam® (Boehringer Ingelheim). Hay genéricos de varios laboratorios.',
        'categoria' => 'Antiinflamatorio (AINE)',
        'especies' => 'Perros y gatos',
        'presentacion' => 'Suspensión oral con jeringa dosificadora por kg: frascos de 10, 32 y 100 ml (perros) · 3 y 15 ml (gatos)',
        'via' => 'Oral (sobre el alimento o directo en la boca)',
        'indicaciones' => 'EJEMPLO ORIENTATIVO, verificar siempre con el prospecto aprobado.
Alivio de la inflamación y el dolor en trastornos musculoesqueléticos agudos y crónicos (artrosis, displasia, traumatismos). En gatos, también dolor postoperatorio leve a moderado tras una dosis inyectable.',
        'dosis' => 'Perros: 0,2 mg/kg el primer día y luego 0,1 mg/kg una vez por día (la jeringa viene graduada por kg).
Gatos: 0,1 mg/kg el primer día y luego 0,05 mg/kg una vez por día.
Si no hay mejoría a los 10 días, reevaluar. Dar con comida.',
        'contraindicaciones' => 'Hembras preñadas o en lactancia. Animales con úlcera o sangrado gastrointestinal, insuficiencia renal, hepática o cardíaca, o trastornos de coagulación. Deshidratación o hipotensión. Hipersensibilidad al meloxicam. Perros o gatos de menos de 6 semanas. No combinar con otros AINE ni corticoides.',
        'efectos_adversos' => 'Ocasionales: vómitos, diarrea, falta de apetito, decaimiento, sangre en heces. Muy raros: aumento de enzimas hepáticas o falla renal. Si aparecen, suspender y consultar. En gatos respetar estrictamente la dosis.',
        'periodo_retiro' => 'No aplica (especies de compañía)',
        'argumentos_venta' => '• Una sola toma diaria, fácil de cumplir para el tutor.
• Jeringa graduada por kg: dosis exacta sin cuentas.
• Sabor palatable, se mezcla con la comida.
• Sirve para dolor agudo y para tratamientos largos de artrosis: genera recompra mensual.
• Formato perro y formato gato: una sola marca para toda la clínica.',
        'competidores' => 'Carprofeno (Rimadyl y genéricos), Firocoxib (Previcox), Robenacoxib (Onsior), Grapiprant (Galliprant), otros meloxicam genéricos',
        'precio_referencia' => '18500',
        'ficha_url' => 'https://www.ema.europa.eu/en/medicines/veterinary/EPAR/metacam',
];
