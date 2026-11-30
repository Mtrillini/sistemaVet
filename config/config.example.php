<?php
/**
 * Copiá este archivo como config.php y completá tus datos.
 * config.php NO debe subirse a repositorios públicos.
 */
return [
    // --- Base de datos MySQL ---
    'db_host' => '127.0.0.1',
    'db_port' => 3306,
    'db_name' => 'vetvisitas',
    'db_user' => 'root',
    'db_pass' => '',

    // --- Google Maps Platform ---
    // API key con "Maps JavaScript API" y "Places API (New)" habilitadas.
    // Restringila por referente HTTP (tu dominio) en Google Cloud Console.
    'google_maps_api_key' => '',
    // Map ID para marcadores avanzados. 'DEMO_MAP_ID' sirve para pruebas.
    'google_map_id' => 'DEMO_MAP_ID',

    // Centro inicial del mapa (por defecto: Buenos Aires)
    'map_center_lat' => -34.6037,
    'map_center_lng' => -58.3816,
    'map_zoom'       => 13,

    // --- Reglas de alertas ---
    'dias_seguimiento' => 7,   // "Visitaste esta veterinaria hace X días, ¿qué pasó?"

    'timezone' => 'America/Argentina/Buenos_Aires',
];
