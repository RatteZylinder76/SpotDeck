'use strict';

// Each head pivots at the nape. Each jacket is centered on the pelvis.
module.exports = [
  {
    name:'Vera', look:'Reflektierende Fliegerjacke', move:'groove', w:19, hip:13, scale:0.98,
    skin:'#c38872', hair:'#bea28a', top:'#697b73', leg:'#353942', shoe:'#898888', cut:'taper',
    head:`
      <path d="M-5-9Q-3-2-5 3Q0 7 6 3L4-9Z" fill="var(--skin)"/>
      <path d="M-5-8Q-1-3 5-6L5-2Q1 1-4-1Z" fill="#a16b61"/>
      <path d="M-8.8-16Q-12-19-11-12Q-10-8-7-10M8-17Q11-20 11-15Q11-11 8-11" fill="var(--skin)"/>
      <path d="M-9-19Q-10-29-1-30Q9-31 10-21L8-10Q5-5 0-5Q-7-5-8-12Z" fill="var(--skin)"/>
      <path d="M-10-18Q-12-22-9-27Q-10-30-5-30Q-3-34 2-31Q5-33 8-29Q12-28 11-23L10-16L7-12L7-16Q3-14 3-10L0-12L-2-7L-4-11L-6-9L-8-15Z" fill="var(--hair)"/>
      <path d="M-10-22Q-6-29 1-29Q4-29 7-27M-6-22Q-1-27 4-25M0-19Q3-23 8-22" fill="none" stroke="#e0c3a4" stroke-width="1.25" stroke-linecap="round"/>
      <path d="M-7-16Q-5-13-4-11M-1-14L-2-9M5-18L4-13" fill="none" stroke="#8a736b" stroke-width="1.15"/>
      <path d="M-10-12Q-12-9-9-9M10-14Q12-13 10-11" fill="none" stroke="#dfcfac" stroke-width="1.1"/>`,
    torso:`
      <path d="M-5-50Q-12-49-18-46Q-21-44-20-39L-17-31Q-17-14-15-5L-13 3Q0 7 14 2Q17-6 17-17L18-32L21-40Q21-45 17-46L6-50Z" fill="var(--top)" stroke="#384643" stroke-width=".85"/>
      <path d="M-16-43Q-18-32-14-18L-12-4L-6-2Q-8-12-7-23Q-12-33-10-41ZM10-40Q14-29 11-22L8-4L15-5L18-33L17-42Z" fill="#4a605b"/>
      <path d="M-18-40L-13-43Q-1-37 13-43L18-40L18-36Q5-32 0-32Q-9-33-17-36Z" fill="#aebdb1"/>
      <path d="M-17-36Q0-29 18-36M-14-16Q-9-10-2-9M7-11L13-16" fill="none" stroke="#819186" stroke-width="1.1"/>
      <path d="M-16-30L-14-13M15-31L13-21" fill="none" stroke="#344840" stroke-width=".8"/>
      <path d="M-4-50L-6-52Q0-55 6-51L7-48Q1-44-6-48Z" fill="#384944"/>
      <path d="M-5-50Q1-47 6-50" fill="none" stroke="#9eaa98" stroke-width=".9"/>
      <path d="M-13-3Q0 1 14-4L13 3Q1 7-12 3Z" fill="#3c4846"/>
      <path d="M-10-2L-10 2M-7-1L-7 3M7 0L7 3M10-1L10 2" stroke="#66776e" stroke-width=".7"/>
      <path d="M10-36L14-37L14-34L10-33Z" fill="#c6a579"/>`
  },
  {
    name:'Imani', look:'Netzshirt mit Zöpfen', move:'wave', w:15, hip:14, scale:1.04,
    skin:'#925d49', hair:'#332727', top:'#615265', leg:'#525065', shoe:'#c4b8aa', cut:'wide',
    head:`
      <path d="M-5-11L-5 3Q0 7 6 2L5-11Z" fill="var(--skin)"/>
      <path d="M-7-12Q-11-20-8-25Q-4-32 3-29Q10-29 11-22L8-12L4-7Q-2-4-7-12Z" fill="var(--skin)"/>
      <path d="M-9-18Q-13-19-11-12L-8-10M8-18Q12-20 11-14L9-12" fill="var(--skin)"/>
      <path d="M-9-23Q-8-29-3-30Q4-32 9-27Q12-23 10-18L9-11L6-13L2-9L-3-11L-7-9L-10-16Z" fill="var(--hair)"/>
      <g fill="none" stroke-linecap="round">
        <path d="M-5-27Q-8-23-8-18M-1-28Q-4-23-4-16M3-28Q0-22 0-15M7-26Q5-21 5-16" stroke="#916652" stroke-width=".9"/>
        <path d="M-8-16Q-12-11-9-5T-11 5Q-12 9-10 12M-4-14Q-7-7-4-3T-5 7Q-7 12-4 19M0-15Q-2-9 1-4T1 6Q-1 11 2 15M5-15Q4-9 7-3T6 8Q5 13 9 17M9-17Q8-11 11-7T10 2Q9 5 12 9" stroke="#2b2325" stroke-width="3.6"/>
        <path d="M-8-16Q-12-11-9-5T-11 5Q-12 9-10 12M-4-14Q-7-7-4-3T-5 7Q-7 12-4 19M0-15Q-2-9 1-4T1 6Q-1 11 2 15M5-15Q4-9 7-3T6 8Q5 13 9 17M9-17Q8-11 11-7T10 2Q9 5 12 9" stroke="#66483f" stroke-width="1.15" stroke-dasharray="1.3 2.4"/>
        <path d="M-12 5L-10 5M-6 14L-4 14M6 9L8 9M1 3L3 3" stroke="#cda96c" stroke-width="1.5"/>
      </g>`,
    torso:`
      <path d="M-5-50Q-10-49-16-45L-16-38Q-13-31-12-24Q-12-16-14-8L-14 2Q-1 7 15 2L14-8Q11-18 12-25L17-41L16-45L6-50Z" fill="var(--top)"/>
      <path d="M-13-44L-5-49Q0-46 6-49L14-45L12-34Q6-29 0-29Q-7-29-13-34Z" fill="#8c635c"/>
      <path d="M-13-43L-3-30M-9-46L3-30M-4-47L8-33M2-47L12-36M7-47L13-40M-12-37L-4-47M-11-33L0-47M-7-31L5-47M-2-30L10-46M3-30L13-42" fill="none" stroke="#473c48" stroke-width=".85"/>
      <path d="M-13-35Q-5-30 0-30Q6-30 13-35L12-29Q7-24 0-24Q-7-25-12-29Z" fill="#453e48"/>
      <path d="M-12-31Q0-22 12-31" fill="none" stroke="#be9488" stroke-width="1.2"/>
      <path d="M-12-25L-8-22L-7-5L-13-4ZM13-25L8-22L8-4L14-6Z" fill="#493e50"/>
      <path d="M-6-20Q-2-18 2-19M-3-11L8-13" fill="none" stroke="#897086" stroke-width="1"/>
      <path d="M-14-6Q0-3 14-7L15 1Q0 6-14 2Z" fill="#946152"/>
      <path d="M-14-8Q0-3 14-9L14-5Q0 0-14-4Z" fill="#4c414e"/>
      <path d="M-7-49Q0-44 7-49" fill="none" stroke="#b89987" stroke-width="1.1"/>`
  },
  {
    name:'Mika', look:'Gesteppte Kupferweste', move:'bounce', w:20, hip:16, scale:0.97,
    skin:'#a87556', hair:'#412c2a', top:'#785749', leg:'#454842', shoe:'#a49d88', cut:'straight',
    head:`
      <path d="M-5-11L-5 3Q0 7 6 3L5-11Z" fill="var(--skin)"/>
      <path d="M-9-18Q-12-20-11-14Q-11-10-8-10M9-17Q12-19 11-13L8-10Z" fill="var(--skin)"/>
      <path d="M-10-21Q-9-30 0-30Q10-30 10-21L8-10Q5-5 0-5Q-7-6-9-13Z" fill="var(--skin)"/>
      <path d="M-10-14Q-15-15-12-19Q-16-21-13-25Q-14-29-10-30Q-9-35-5-33Q-2-37 2-34Q6-37 9-32Q14-33 13-28Q17-26 14-22Q16-18 12-16Q12-11 8-11Q6-6 2-9Q-2-5-5-9Q-10-7-10-14Z" fill="var(--hair)"/>
      <path d="M-12-24Q-13-28-9-28Q-9-31-6-31M-4-32Q-2-34 1-32M3-30Q6-33 8-29M9-26Q13-27 12-23M-11-19Q-9-22-7-20M-6-26Q-5-30-2-27M2-25Q3-28 6-26M-2-19Q0-22 2-20M6-16Q8-19 9-17" fill="none" stroke="#735244" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M-8-12Q-6-16-3-13Q0-16 2-13Q4-16 7-14" fill="none" stroke="#493430" stroke-width="2.1"/>
      <circle cx="-10" cy="-12" r="1" fill="#c5a781"/>`,
    torso:`
      <path d="M-6-50L-18-46Q-22-44-21-39L-17-29L-16 0Q0 7 17 1L18-27L22-40Q23-45 17-47L6-50Z" fill="#535451" stroke="#3d3b39" stroke-width=".8"/>
      <path d="M-6-51Q-10-51-15-48Q-12-36-17-31L-18-18L-17 1Q0 7 18 2L17-31Q12-36 15-48L6-51Z" fill="var(--top)" stroke="#4e413d" stroke-width=".8"/>
      <path d="M-6-50Q-10-51-15-48Q-14-40-16-35L-11-36Q0-45 10-36L16-34Q14-42 15-47Z" fill="#916c51"/>
      <path d="M-15-32Q-8-33-2-30Q1-28 5-30Q11-33 16-31M-17-23Q-7-25-1-21Q2-20 6-22Q12-25 17-22M-17-13Q-10-16-2-12Q3-9 7-12Q13-15 17-13M-17-5Q-8-7-1-4Q3-2 8-5Q12-7 17-5" fill="none" stroke="#57443e" stroke-width="1.5"/>
      <path d="M-13-33L-7-33M6-31L13-33M-13-24L-7-24M6-22L12-24M-13-14L-7-14M7-12L13-14" fill="none" stroke="#a27c5c" stroke-width="1"/>
      <path d="M-3-49Q-1-43-3-38M-14-46Q-12-39-15-34M14-46Q12-39 15-34" fill="none" stroke="#523f39" stroke-width="1"/>
      <path d="M-6-51Q0-54 6-51L8-47Q0-44-7-47Z" fill="#564c43"/>
      <path d="M-17 0Q0 4 17 0L17 3Q0 8-17 3Z" fill="#514844"/>
      <path d="M8-41L13-40L13-37L8-38Z" fill="#c3a774"/>`
  },
  {
    name:'Juno', look:'Kobaltblaue Kurzjacke', move:'shuffle', w:15, hip:13, scale:0.94,
    skin:'#d29878', hair:'#d69a88', top:'#526b9a', leg:'#363743', shoe:'#bbb6b9', cut:'flare',
    head:`
      <path d="M-5-10L-5 3Q0 6 6 2L5-10Z" fill="var(--skin)"/>
      <path d="M-9-20Q-9-29-1-30Q9-31 10-23Q10-17 8-10Q4-5 0-5Q-7-6-9-13Z" fill="var(--skin)"/>
      <path d="M-2-29Q7-32 10-24Q11-15 7-10L1-7L-3-11Z" fill="#a68577"/>
      <path d="M3-21L8-24M2-17L9-21M3-14L8-17" fill="none" stroke="#c6ac95" stroke-width="1.05" stroke-linecap="round"/>
      <path d="M-10-22Q-12-31-4-32Q2-34 8-29L3-27Q0-24-1-17Q-1-12-6-7L-4-12Q-7-7-12-8L-9-12L-13-10Q-12-13-13-17Z" fill="var(--hair)"/>
      <path d="M-10-22Q-9-28-3-29M-9-17Q-4-20-4-24M-8-12Q-5-15-4-19" fill="none" stroke="#ecb49a" stroke-width="1.25" stroke-linecap="round"/>
      <path d="M8-15Q12-19 11-13Q11-10 8-10Z" fill="var(--skin)"/>
      <path d="M10-12Q13-9 10-7Q7-6 8-10" fill="none" stroke="#dcc9a4" stroke-width="1.25"/>`,
    torso:`
      <path d="M-10-17Q-9-9-13-1Q-1 4 13 0Q9-8 10-16Z" fill="var(--skin)"/>
      <path d="M-11-17L11-17L11-12Q5-10-3-11L-10-9Z" fill="#b48069"/>
      <path d="M-5-50L-15-46Q-18-45-17-39L-13-33Q-12-29-13-17L-12-12Q0-7 13-14L12-26Q11-32 17-40Q18-45 14-46L5-50Z" fill="var(--top)" stroke="#394863" stroke-width=".9"/>
      <path d="M-14-45L-9-47Q-9-39-2-38L2-37Q8-41 11-47L15-45L13-37L3-31L-6-32L-13-37Z" fill="#758bb3"/>
      <path d="M-15-40L-4-34L3-33L14-40M-11-27Q-6-25-1-26M4-18L10-22" fill="none" stroke="#a9afbf" stroke-width="1"/>
      <path d="M-13-34Q-10-30-10-26L-8-14L-12-15ZM13-35Q9-30 9-25L7-16L12-18Z" fill="#394f76"/>
      <path d="M-12-15Q-2-10 12-17L13-13Q1-6-12-11Z" fill="#384966"/>
      <path d="M-6-50L0-47L6-50L7-48L2-43L-7-47Z" fill="#304663"/>
      <path d="M4-29L9-30L8-27L4-26Z" fill="#dcac84"/>
      <path d="M-13-2Q0 2 13-2L14 3Q1 7-14 3Z" fill="#434451"/>
      <path d="M-8 0L-8 4M7 0L7 4" stroke="#8a8190" stroke-width="1.5"/>`
  },
  {
    name:'Ari', look:'Langer Karoschal', move:'lean', w:17, hip:12, scale:1.075,
    skin:'#a97663', hair:'#4e403d', top:'#565f53', leg:'#584b47', shoe:'#928473', cut:'straight',
    head:`
      <path d="M-5-10L-5 4Q0 7 6 3L5-10Z" fill="var(--skin)"/>
      <path d="M-9-21Q-9-30 0-30Q9-30 10-22L8-11Q5-6 1-5Q-7-6-9-13Z" fill="var(--skin)"/>
      <path d="M-8-21Q-11-31-1-31Q7-32 10-23L9-14Q6-11 6-7Q3-9 1-6Q-1-3-5-4L-4-7L-8-6L-7-10L-11-12Z" fill="var(--hair)"/>
      <path d="M-11-21Q-12-28-6-32Q3-35 8-30Q11-29 11-21L9-18L-10-17Z" fill="#a77c52" stroke="#705a45" stroke-width=".8"/>
      <path d="M-11-22Q-1-27 10-23L11-17Q1-20-10-15Z" fill="#8c694d"/>
      <path d="M-8-21L-7-17M-4-23L-3-18M0-24L1-19M4-24L5-20M8-23L9-19M-5-30Q-8-28-8-25M2-32Q4-28 4-26" fill="none" stroke="#c19462" stroke-width="1"/>
      <path d="M-8-12Q-8-9-6-9M0-12Q-1-9-3-8M6-12L4-9" fill="none" stroke="#735749" stroke-width="1.2"/>`,
    torso:`
      <path d="M-5-50L-16-46Q-20-44-18-39L-14-31L-15-14L-14 2Q-5 5 1 3Q9 5 15 1L13-17L13-29L18-40Q20-44 16-46L5-50Z" fill="var(--top)" stroke="#41443f" stroke-width=".9"/>
      <path d="M-16-41Q-12-39-9-41L-10-29L-11-4L-14-1L-13-30ZM13-40Q10-32 9-25L10-6L14-3L12-20L14-34Z" fill="#454f46"/>
      <path d="M-14-39Q0-35 14-40M-1-35Q-2-25 0-13L0 0M-11-9L-4-8M7-14L12-16" fill="none" stroke="#75806b" stroke-width="1.05"/>
      <path d="M-13 1Q-6 3-1 1L1-4L3 2Q9 4 14 0" fill="none" stroke="#373f3a" stroke-width="1.2"/>
      <path d="M-8-49Q-4-44 0-44Q0-35 4-28Q7-22 5-13L5-7L13-10Q16-18 12-27L7-37L6-48Z" fill="#935b5d" stroke="#65424b" stroke-width=".8"/>
      <path d="M1-39L8-41M2-35L10-37M5-25L12-27M6-21L14-23M5-11L13-14" stroke="#c79479" stroke-width="1.6"/>
      <path d="M2-44Q3-35 8-27T8-8M5-45Q6-35 10-28T11-10" fill="none" stroke="#68495a" stroke-width="1.1"/>
      <path d="M5-7L5-4M7-8L7-5M9-8L10-5M12-9L13-6" fill="none" stroke="#c59b80" stroke-width="1"/>
      <path d="M-7-51Q0-47 6-52L9-49L8-45Q3-42-2-43L-9-47Z" fill="#ad7270"/>
      <path d="M-7-49Q0-44 7-48" fill="none" stroke="#d19a81" stroke-width="1.3"/>`
  },
  {
    name:'Esra', look:'Terrakotta Trainingsjacke', move:'house', w:16, hip:14, scale:1.01,
    skin:'#bb856e', hair:'#433331', top:'#ab6957', leg:'#525062', shoe:'#b8b2a1', cut:'wide',
    head:`
      <path d="M-5-9Q-3-3-5 3Q0 8 6 3L5-9Z" fill="var(--skin)"/>
      <path d="M-9-19Q-10-29-1-30Q10-31 10-21L9-12Q5-6 0-5Q-7-6-9-13Z" fill="var(--skin)"/>
      <path d="M-8-17Q-12-19-11-13Q-10-10-8-11M8-18Q12-20 11-14L8-12Z" fill="var(--skin)"/>
      <path d="M-9-16Q-12-23-7-28Q-1-33 6-29Q11-27 11-20Q11-14 7-10Q5-8 4-7Q-1-11-7-10Z" fill="var(--hair)"/>
      <path d="M-9-21Q-2-16 5-18M-8-25Q-4-20 4-20M0-28Q3-24 7-24M-5-14Q0-13 5-16" fill="none" stroke="#705449" stroke-width="1.1" stroke-linecap="round"/>
      <path d="M4-25Q5-29 10-29Q16-29 16-23Q18-17 12-16Q7-14 4-19Z" fill="#4c3b39" stroke="#342929" stroke-width="1"/>
      <path d="M7-26Q13-31 14-25Q15-21 11-19Q7-17 6-21Q5-24 10-26Q13-27 12-24L10-22" fill="none" stroke="#796052" stroke-width="1.25" stroke-linecap="round"/>
      <path d="M6-17L14-26" stroke="#c3a984" stroke-width="1.15" stroke-linecap="round"/>
      <circle cx="-10.3" cy="-12.2" r="1.3" fill="#dab992"/>`,
    torso:`
      <path d="M-6-50L-16-46Q-19-45-18-40L-15-31L-15-12Q-16-7-14 1Q-2 7 14 2Q16-5 15-12L14-29L18-40Q20-45 16-46L6-50Z" fill="var(--top)" stroke="#704b47" stroke-width=".9"/>
      <path d="M-16-44L-11-47L-5-44Q-1-38 3-35Q11-32 15-33L14-26Q7-25 0-29Q-8-34-16-35Z" fill="#d09877"/>
      <path d="M-16-36Q-9-36-2-31Q5-25 14-26L14-22Q4-21-3-27Q-11-32-15-31Z" fill="#62505a"/>
      <path d="M-14-17L-10-13L-8-1L-13-2ZM13-17L10-15L8-2L14-3Z" fill="#8f584f"/>
      <path d="M-10-11L-4-8M3-7L9-11M-15-39Q-8-38-4-34" fill="none" stroke="#bf8470" stroke-width="1.15"/>
      <path d="M-14-3Q0 1 14-4L14 2Q1 6-14 2Z" fill="#67515a"/>
      <path d="M-9-2L-9 2M-6-1L-6 2M7-1L7 2M10-2L10 1" stroke="#a07976" stroke-width=".8"/>
      <path d="M-6-51Q0-53 6-51L8-48L5-46Q-1-44-7-47Z" fill="#6d5059"/>
      <path d="M-5-49Q0-47 5-49" fill="none" stroke="#d09c80" stroke-width="1"/>
      <path d="M7-39L10-40L12-37L9-36Z" fill="#c5ac8c"/>`
  }
];
