<?php
return [
    'commission'       => 0.08,   // your cut of each delivered lot
    'points_per_bag'   => 10,
    'point_value_kes'  => 0.10,   // 100 points = KES 10
    'slot_capacity'    => 6,
    'slots'            => ['08:00-10:00', '10:00-12:00', '14:00-16:00', '16:00-18:00'],
    'points'           => ['organic' => 5, 'recyclable' => 10, 'hazardous' => 8, 'residual' => 2],
    'categories'       => ['organic', 'recyclable', 'hazardous', 'residual'],
    'rewards' => [
        'airtime50' => ['label' => 'KES 50 airtime',       'points' => 500],
        'data1gb'   => ['label' => '1 GB data bundle',     'points' => 900],
        'mpesa100'  => ['label' => 'KES 100 M-Pesa',       'points' => 1000],
        'stickers5' => ['label' => '5 free bag stickers',  'points' => 300],
        'trees3'    => ['label' => 'Plant 3 seedlings',    'points' => 400],
    ],
    'admin_email' => env('ADMIN_EMAIL'),
    'mpesa' => [
        'env' => env('MPESA_ENV', 'sandbox'), 'key' => env('MPESA_KEY'), 'secret' => env('MPESA_SECRET'),
        'shortcode' => env('MPESA_SHORTCODE'), 'passkey' => env('MPESA_PASSKEY'), 'callback_key' => env('MPESA_CALLBACK_KEY'),
    ],
];
