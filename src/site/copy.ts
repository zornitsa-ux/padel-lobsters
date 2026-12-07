// Site copy, signed off by the organizers. Change it here, not in the pages.

export const CONTACT_LEAD = 'Questions? Want to connect?'

export const HOME = {
  title: "Amsterdam's international padel community",
  description:
    'Padel players from all over the world who call Amsterdam home. Tournaments, leagues and trainings, run by players. Come and play with us.',
  heading: "Amsterdam's international padel community",
  intro:
    "We are a group of passionate padel players who found new friends and challengers through this wonderful sport. We come from across the globe but call Amsterdam our home, and now we're building a community with active events, leagues, and trainings to help every member on their own padel journey.",
  eventsCta: 'See upcoming events',
  signIn: 'Already a member? Sign in',
  nextEventHeading: 'Next event',
  joinHeading: 'Join us',
  steps: {
    event: { lead: 'Sign up for an event.', rest: 'Most of us met each other on court.' },
    group: {
      lead: 'Join our WhatsApp community',
      rest: 'to chat, share games, and hear about new events first.',
    },
    friend: { lead: 'Bring a friend.', rest: "Padel's better with four anyway." },
  },
} as const

export const CALENDAR = {
  title: 'Padel events in Amsterdam',
  description:
    'Upcoming Padel Lobsters events in Amsterdam, with dates, venues and spots left, and the events we’ve played so far.',
  heading: 'Events',
  intro: 'Every event has its own page with the details. Pick one to see it and sign up.',
  upcomingHeading: 'Upcoming events',
  noUpcoming: 'No upcoming events right now. Check back soon, the next one is around the corner.',
  closed: 'Sign-ups closed',
  pastHeading: 'Past events',
  loadFailed: 'We couldn’t load the events just now. Reload to try again, or',
  loadFailedLink: 'see them in the app',
} as const

export const HOW_IT_WORKS = {
  title: 'How it works',
  description:
    'How Padel Lobsters events work in Amsterdam: signing up, levels, formats and your first event.',
  heading: 'How it works',
  intro: 'Joining an event is easy. This page gives you the details for how to join.',
  sections: [
    {
      heading: 'Signing up',
      paragraphs: [
        'Every event has its own page with the date, the venue, the price and the spots left. If the event is intended for a certain level range or gender, it will say so. Tap “Join to play” there.',
        'The first time, you make an account with your email address and answer a few questions about your padel level and to help us know you a little. After that you can join events.',
        'When an event is full you can join the waitlist. The waitlist isn’t automated at this time, but players can use it to find a substitute if they cannot make it. We recommend you join the WhatsApp community to help get in touch with each other and see when spots are available.',
        'You can transfer your spot to another player in the app, up to 12 hours before the start. After that, get in touch with us. Coming in 2027 will be expanding ticketing options to allow more control and easier planning.',
      ],
    },
    {
      heading: 'Levels',
      paragraphs: [
        'When you sign up we ask five short questions about your padel progress so far. If you have a Playtomic level, you add that too.',
        'If you don’t have a Playtomic level, the five questions are used for a rough level to help put you in the right games.',
        'We use levels to set up games that are fun for everyone on court.',
      ],
    },
    {
      heading: 'Formats',
      paragraphs: [
        'Most of our events are Americano: short matches, a new game every round, and points that add up over the session. We always have a social time after with included food, drinks, and often raffles - plus prizes for the winner. We are always trying new formats and have also run King of the Court and Mexicanos. In 2027, we’re excited to try some new ideas, and your feedback helps shape the events we run.',
        'We also run an internal league. This is great for competitive players that want to play with a consistent partner for multiple matches. Our league uses a group stage with a playoff each season. Seasons typically run for around 10 - 12 weeks. If you don’t have a partner, we’re happy to help connect you with someone. It’s a low risk way to try competing and meet new people.',
        'The format is on each event page. If it’s new to you, ask one of us in advance in WhatsApp, or on the day.',
      ],
    },
    {
      heading: 'Your first event',
      paragraphs: [
        'You don’t need to know anyone to sign up. Many of us met each other on the court or over a drink. Please arrive 15 minutes early for gathering and instructions, and plan to stay after for drinks and bites.',
        'At most events the app shows your matches on the day: which court, and who you play with and against. Organizers enter scores throughout the night, or at the end depending on the format, and you can see your stats anytime in the app.',
      ],
    },
  ],
  eventsCta: 'See upcoming events',
  faqLead: 'Something we didn’t cover?',
  faqLink: 'Read the FAQ',
} as const

export const FAQ = {
  title: 'FAQ',
  description:
    'Common questions about playing padel with Padel Lobsters in Amsterdam: joining, levels, prices and full events.',
  heading: 'Frequently asked questions',
  items: [
    {
      question: 'How do I join?',
      answer:
        'Sign up for an event. The first time, you make an account with your email address, and that’s all there is to joining.',
    },
    {
      question: 'I’m new to padel. Can I play?',
      answer:
        'Yes. Tell us where you are when you sign up. If you’re not sure an event suits you, write to us first and we’ll help you pick one.',
    },
    {
      question: 'I’m a more advanced player. Will there be others at my level?',
      answer:
        'We have members at all levels. Anyone playing up to Playtomic 4 will likely find a good challenge (more advanced and want to help us build this part of the community? Reach out to us). Our social events mix players across several rounds, and our matchmaking system aims to keep the court levels tight and balanced. Some events are level restricted to more advanced players.',
    },
    {
      question: 'I don’t have a Playtomic level. Is that a problem?',
      answer: 'Not at all. The five short questions you answer when you sign up are enough.',
    },
    {
      question: 'Do I need to bring a partner?',
      answer:
        'It depends on the event. For some you sign up alone, for others as a team of two. The event page says which. Need help finding someone? Ask in our WhatsApp.',
    },
    {
      question: 'What does it cost, and what’s included?',
      answer:
        'Each event has its own price, shown on its page. Most events include drinks and bites after, and we often have giveaways and prizes.',
    },
    {
      question: 'The event I want is full. Now what?',
      answer:
        'Join the waitlist on the event page. If someone can’t make it, we direct them to the waitlist to fill their spot.',
    },
    {
      question: 'I signed up and can’t come. What do I do?',
      answer:
        'Transfer your spot to another player in the app, up to 12 hours before the start. After that, get in touch with us.',
    },
    {
      question: 'Where do you play?',
      answer:
        'Many of our events happen at Plaza Padel in Amsterdam, and our members play regularly at clubs all over Amsterdam and outside it. Each event page has the venue.',
    },
    {
      question: 'Is everything in English?',
      answer:
        'Yes. We come from all over, so English is used for the app and instructions. Many members speak many languages, you’ll likely find your native language on the court.',
    },
  ],
  contactQuestion: 'How do I reach you?',
  contactLead: 'Write to',
  eventsCta: 'See upcoming events',
} as const

interface Organizer {
  name: string
  /** ISO country code of a flag in `public/flags/`, lower case. */
  country: string
  countryName: string
  note: string
}

interface AboutSection {
  heading: string
  paragraphs: readonly string[]
}

interface AboutCopy {
  title: string
  description: string
  heading: string
  /** The owner's text about the group, one string per paragraph. */
  story: readonly string[]
  signOff: string
  who: AboutSection & {
    organizersLead: string
    organizers: readonly Organizer[]
    contactLead: string
  }
  why: AboutSection
}

export const ABOUT: AboutCopy = {
  title: 'About us',
  description: 'About Padel Lobsters, the international padel community in Amsterdam.',
  heading: 'About Us',
  story: [
    'Why start a community? In truth, we didn’t mean to. We just wanted to play padel and needed people to do that with. In time, we found that and much more. We found there’s a real desire to meet and connect with others, to build relationships, and to challenge ourselves with new opponents - all in the hopes that it would help us reach that mythical next level of the sport.',
    'Our little group kept growing, and before we knew it, we were filling clubs and running our own tournaments. Now, we’re excited to see where it all can lead. With over 150 members from 23 countries, we think we’re on the way to something great.',
    'At Padel Lobsters, we promote fair, social, competitive play. We believe in challenging ourselves, laughing together, and learning along the way. We believe everyone can reach great levels, and they can have fun getting there with a supportive community behind them.',
    'If you’re interested in the same things we are, we’d love to meet you.',
  ],
  signOff: '- Padel Lobsters',
  who: {
    heading: 'Who We Are',
    paragraphs: [
      'We are from many parts of the globe near and far, but we call Amsterdam our home. We are a group started by players with the goal to help players. Every member who comes to an event, plays in a match, or signs up for the league helps make us successful.',
    ],
    organizersLead: 'The boring administration efforts and fiddly bits are primarily handled by',
    organizers: [
      {
        name: 'Uziel',
        country: 'cl',
        countryName: 'Chile',
        note: 'the OG who started it all with Yes Another Padel Group',
      },
      {
        name: 'Zornitsa',
        country: 'bg',
        countryName: 'Bulgaria',
        note: 'Queen of the Court and visionary',
      },
      {
        name: 'Jon',
        country: 'us',
        countryName: 'United States',
        note: 'tech wizard',
      },
    ],
    contactLead: 'If we can help or be of service, we’d love to hear from you at',
  },
  why: {
    heading: 'Why Lobsters',
    paragraphs: [
      'True to fashion, it’s a corny joke. One day on the court, after many lobs led to the giggles, someone joked "you’re such lobsters!" - and with that, we found our identity.',
    ],
  },
}

/** About us is built and linked once its text is in (DECISIONS D-6a). */
export const ABOUT_READY = ABOUT.story.length > 0
