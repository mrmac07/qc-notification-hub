window.QC_TEMPLATES = [
  {
    id: 'rm_info',
    title: 'Raw Material Rejection (Info)',
    shortTitle: 'RM Rejection Info',
    badge: 'Email + WhatsApp',
    color: '#dc2626',
    icon: 'alert',
    description: 'Shift rejection notice with multi-lot inline photo table, Accounts claim toggle & WhatsApp message generator.'
  },
  {
    id: 'rm_form',
    title: 'Raw Material Rejection (Form)',
    shortTitle: 'RM Rejection Form',
    badge: 'Warehouse Record',
    color: '#ea580c',
    icon: 'file-warning',
    description: 'Send Rejected Raw Material Record form to Warehouse & Export with quick remarks.'
  },
  {
    id: 'fg_form',
    title: 'Finished Goods Rejection (Form)',
    shortTitle: 'FG Rejection Form',
    badge: 'Warehouse Record',
    color: '#b91c1c',
    icon: 'package-x',
    description: 'Send Rejected Finished Product Record form to Warehouse & Export with editable body.'
  },
  {
    id: 'pfo',
    title: 'PFO — Flush Out Record',
    shortTitle: 'PFO Record',
    badge: 'Flush Out',
    color: '#0284c7',
    icon: 'droplets',
    description: 'Send Flush Out Record (single or multiple PFO numbers) to Warehouse & QC team.'
  },
  {
    id: 'pco',
    title: 'PCO — Change Over Record',
    shortTitle: 'PCO Record',
    badge: 'Change Over',
    color: '#7c3aed',
    icon: 'repeat',
    description: 'Send Change Over Record (single or multiple PCO numbers) to Warehouse & QC team.'
  },
  {
    id: 'balance',
    title: 'Production Balance Record',
    shortTitle: 'Prod. Balance',
    badge: 'Balance Record',
    color: '#0d9488',
    icon: 'scale',
    description: 'Send Production / Raw Material Balance Record for completed Work Orders.'
  }
];

window.QC_DEFAULT_SETTINGS = {
  scriptUrl: '',
  deviceLabel: '',
  autoArchiveOnEml: true,
  emailPhotoQuality: 'high', // 'high' (max 1920px 92% JPEG for Outlook safety) or 'original' (full raw upload)
  maxPhotos: 12,
  prefixes: {
    wo: 'PRD26-0',
    reg: 'REG118',
    pfo: 'PFO-',
    pco: 'PCO-'
  },
  defaults: {
    location: '5 PIONEER',
    bagWeight: 25
  },
  waActions: [
    'Unfit, to be disposed and email will be sent.',
    'Unfit, sell to third party and email will be sent.',
    'On hold, pending further QC evaluation and email will be sent.'
  ],
  timings: [
    'ASAP',
    'AS GIVEN',
    'NO NEED'
  ],
  statuses: [
    'UNFIT',
    'ON HOLD',
    'CONDITIONAL'
  ],
  commonReasons: [
    'Beetle pupa stage with water contamination',
    'Dark brown coloured particles',
    'Foreign particles',
    'Handling damage',
    'No inner liner inside paper bags',
    'Water contamination',
    'Torn / Damaged bag'
  ],
  remarks: {
    pfo: [
      'Others, keep in 5 Pioneer (Reserved for Micro Test).',
      'Others, keep in 5 Pioneer (Reserved for Next flush out).',
      'Keep in 5 Pioneer.'
    ],
    pco: [
      'Others, keep in 5 Pioneer (Reserved for Next flush out).',
      'Others, keep in 5 Pioneer (Reserved for Micro Test).',
      'Keep in 5 Pioneer.'
    ],
    balance: [
      'Keep in 5 Pioneer.',
      'Return to Warehouse.',
      'Reserved for next Work Order.'
    ],
    rm_form: [
      'Unfit, sell to third party.',
      'Unfit, to be disposed.',
      'Unfit, return to supplier.'
    ],
    fg_form: [
      'Unfit, Sell to third party.',
      'Unfit, to be disposed.',
      'Rework as per QC instruction.'
    ]
  },
  recipients: {
    pfo: {
      to: 'perakash@mitsui-soko.com.sg, aries@mitsui-soko.com.sg, wahidah@mitsui-soko.com.sg, pin_vei@mitsui-soko.com.sg, sarat@mitsui-soko.com.sg, tamil@mitsui-soko.com.sg, suganthy@mitsui-soko.com.sg',
      cc: 'pioneerquality@anbros.com.sg, TuasQualityGroup@anbros.com.sg, joycetham@anbros.com.sg, daphne.khoong@anbros.com.sg, liangyong.tan@anbros.com.sg, kahyee.loh@anbros.com.sg, importteam@anbros.com.sg, dileep.male@anbros.com.sg, Pioneerproduction@anbros.com.sg'
    },
    pco: {
      to: 'perakash@mitsui-soko.com.sg, aries@mitsui-soko.com.sg, wahidah@mitsui-soko.com.sg, pin_vei@mitsui-soko.com.sg, sarat@mitsui-soko.com.sg, tamil@mitsui-soko.com.sg, suganthy@mitsui-soko.com.sg',
      cc: 'pioneerquality@anbros.com.sg, TuasQualityGroup@anbros.com.sg, joycetham@anbros.com.sg, daphne.khoong@anbros.com.sg, liangyong.tan@anbros.com.sg, kahyee.loh@anbros.com.sg, importteam@anbros.com.sg, dileep.male@anbros.com.sg, Pioneerproduction@anbros.com.sg'
    },
    balance: {
      to: 'perakash@mitsui-soko.com.sg, aries@mitsui-soko.com.sg, wahidah@mitsui-soko.com.sg, pin_vei@mitsui-soko.com.sg, sarat@mitsui-soko.com.sg, tamil@mitsui-soko.com.sg, suganthy@mitsui-soko.com.sg',
      cc: 'pioneerquality@anbros.com.sg, TuasQualityGroup@anbros.com.sg, joycetham@anbros.com.sg, daphne.khoong@anbros.com.sg, liangyong.tan@anbros.com.sg, kahyee.loh@anbros.com.sg, r.selvakumar@anbros.com.sg, importteam@anbros.com.sg, dileep.male@anbros.com.sg, Pioneerproduction@anbros.com.sg'
    },
    rm_form: {
      to: 'perakash@mitsui-soko.com.sg, aries@mitsui-soko.com.sg, wahidah@mitsui-soko.com.sg, pin_vei@mitsui-soko.com.sg, sarat@mitsui-soko.com.sg, tamil@mitsui-soko.com.sg, export@anbros.com.sg, suganthy@mitsui-soko.com.sg',
      cc: 'pioneerquality@anbros.com.sg, TuasQualityGroup@anbros.com.sg, joycetham@anbros.com.sg, daphne.khoong@anbros.com.sg, liangyong.tan@anbros.com.sg, kahyee.loh@anbros.com.sg, r.selvakumar@anbros.com.sg, importteam@anbros.com.sg, dileep.male@anbros.com.sg, Pioneerproduction@anbros.com.sg'
    },
    fg_form: {
      to: 'perakash@mitsui-soko.com.sg, aries@mitsui-soko.com.sg, wahidah@mitsui-soko.com.sg, pin_vei@mitsui-soko.com.sg, sarat@mitsui-soko.com.sg, tamil@mitsui-soko.com.sg, suganthy@mitsui-soko.com.sg, export@anbros.com.sg',
      cc: 'pioneerquality@anbros.com.sg, TuasQualityGroup@anbros.com.sg, joycetham@anbros.com.sg, daphne.khoong@anbros.com.sg, liangyong.tan@anbros.com.sg, kahyee.loh@anbros.com.sg, r.selvakumar@anbros.com.sg, importteam@anbros.com.sg, dileep.male@anbros.com.sg, Pioneerproduction@anbros.com.sg'
    },
    rm_info: {
      to: 'johnn@anbros.com.sg, opa@anbros.com.sg, Priya@anbros.com.sg',
      cc: 'balaji@anbros.com.sg, Cuthbert.yuen@anbros.com.sg, r.selvakumar@anbros.com.sg, yintheng@anbros.com.sg, cindy.cheong@anbros.com.sg, joycetham@anbros.com.sg, daphne.khoong@anbros.com.sg, kahyee.loh@anbros.com.sg, liangyong.tan@anbros.com.sg, xinyi@anbros.com.sg, waiyee.law@anbros.com.sg, cynthia.fong@anbros.com.sg, vennitah@anbros.com.sg, vidhya@anbros.com.sg, anson.foong@anbros.com.sg, pravinraj.ganesan@anbros.com.sg, shanmugapriya.gunaseelan@anbros.com.sg, perakash@mitsui-soko.com.sg, aries@mitsui-soko.com.sg, pioneerquality@anbros.com.sg, kishore.annadurai@anbros.com.sg, jocelyn@anbros.com.sg, shaylene.oei@anbros.com.sg, huiping.too@anbros.com.sg, siaucheng.lim@anbros.com.sg, choyyen.lee@anbros.com.sg, shiling.sim@anbros.com.sg, pin_vei@mitsui-soko.com.sg, kaisze.wong@anbros.com.sg, wahidah@mitsui-soko.com.sg, suganthy@mitsui-soko.com.sg, tamil@mitsui-soko.com.sg, Kirthana.chandran@anbros.com.sg, sarat@mitsui-soko.com.sg, dileep.male@anbros.com.sg'
    }
  }
};
