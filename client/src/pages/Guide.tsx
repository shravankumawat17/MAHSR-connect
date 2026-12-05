import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { useDictation } from '../hooks/useDictation';
import {
  loadStopPlaces,
  saveBookingStops,
  saveStopPlaces,
  subtractMinutes,
} from '../utils/pickup';
import { setBookingOwner } from '../utils/account';
import type { JourneyOption, SeatsResponse } from '../types/api';
import './guided.css';

const STATIONS = [
  { code: 'BSR', name: 'Boisar' },
  { code: 'SRT', name: 'Surat' },
  { code: 'ADI', name: 'Ahmedabad' },
] as const;

const DATES = [
  { value: '2027-01-28', label: 'Thu 28 Jan' },
  { value: '2027-01-29', label: 'Fri 29 Jan' },
  { value: '2027-01-30', label: 'Sat 30 Jan' },
];

const STEPS = [
  { id: 'route', label: 'Route' },
  { id: 'date', label: 'Date' },
  { id: 'party', label: 'Passengers' },
  { id: 'train', label: 'Train' },
  { id: 'class', label: 'Class' },
  { id: 'seats', label: 'Seats' },
  { id: 'stops', label: 'Pickup' },
  { id: 'review', label: 'Review & pay' },
] as const;

type StepId = (typeof STEPS)[number]['id'];
type ClassId = 'EC' | 'CC';
type MileMode = 'bus' | 'cab' | 'station' | 'none';

interface ChatEntry {
  id: number;
  role: 'guide' | 'you';
  text: string;
}

interface StoredSeat {
  legIndex: number;
  serviceId: string;
  from: string;
  to: string;
  dep: string;
  arr: string;
  coach: string;
  seat: string;
  classId: string;
  segments: number[];
  fare?: number;
}

interface SeatPlan {
  legIndex: number;
  serviceId: string;
  from: string;
  to: string;
  dep: string;
  arr: string;
  picks: StoredSeat[];
}

interface ParsedFields {
  from?: string;
  to?: string;
  date?: string;
  party?: number;
  classId?: string;
}

const STATION_WORDS: Record<string, string> = {
  mumbai: 'M',
  bkc: 'M',
  thane: 'THN',
  virar: 'VIR',
  boisar: 'BSR',
  vapi: 'VAP',
  bilimora: 'BLM',
  surat: 'SRT',
  bharuch: 'BRC',
  vadodara: 'VDD',
  baroda: 'VDD',
  anand: 'AND',
  ahmedabad: 'ADI',
  sabarmati: 'SBR',
};

function stationName(code: string): string {
  return STATIONS.find((station) => station.code === code)?.name || code;
}

function parseLocalAnswer(raw: string): ParsedFields {
  const q = raw.toLowerCase();
  const parsed: ParsedFields = {};

  const dateMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(q);
  if (dateMatch && DATES.some((date) => date.value === dateMatch[1])) {
    parsed.date = dateMatch[1];
  } else if (/\b28\b|28th/.test(q)) {
    parsed.date = '2027-01-28';
  } else if (/\b30\b|30th/.test(q)) {
    parsed.date = '2027-01-30';
  } else if (/\b29\b|29th|today/.test(q)) {
    parsed.date = '2027-01-29';
  }

  const parts = Object.keys(STATION_WORDS)
    .map((word) => ({ code: STATION_WORDS[word], index: q.indexOf(word) }))
    .filter((entry) => entry.index >= 0)
    .sort((a, b) => a.index - b.index)
    .filter((entry, index, all) => all.findIndex((other) => other.code === entry.code) === index);
  if (parts.length >= 2) {
    parsed.from = parts[0].code;
    parsed.to = parts[1].code;
  } else if (parts.length === 1) {
    const word = Object.keys(STATION_WORDS).find((key) => STATION_WORDS[key] === parts[0].code);
    if (word && q.includes(`to ${word}`)) {
      parsed.to = parts[0].code;
      parsed.from = 'BSR';
    } else {
      parsed.from = parts[0].code;
    }
  }

  const words: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    couple: 2,
  };
  const digitParty = /(\d{1,2})\s*(?:passengers?|people|persons?|adults?|travell?ers?)/.exec(q);
  if (digitParty) {
    const n = parseInt(digitParty[1], 10);
    if (n >= 1 && n <= 6) parsed.party = n;
  } else {
    const wordParty = Object.keys(words).find(
      (word) => new RegExp(`\\b${word}\\b`).test(q)
    );
    if (wordParty) parsed.party = words[wordParty];
    else if (/just me|only me|myself/.test(q)) parsed.party = 1;
  }

  if (q.includes('executive') || q.includes('first class') || /\bec\b/.test(q)) {
    parsed.classId = 'EC';
  } else if (q.includes('chair car') || q.includes('economy') || /\bcc\b/.test(q)) {
    parsed.classId = 'CC';
  }

  return parsed;
}

function candidateSeatBlocks(
  availability: SeatsResponse['availability'],
  party: number,
  defaultSeat: string
): string[][] {
  const blocks: string[][] = [];
  for (const coach of availability || []) {
    const seats = Array.isArray(coach.seats) ? coach.seats : [];
    if (party === 1) {
      if (defaultSeat.startsWith(`${coach.coach}/`)) {
        const label = defaultSeat.split('/')[1];
        if (seats.some((seat) => seat.label === label && seat.free)) {
          blocks.push([defaultSeat]);
        }
      }
      for (const seat of seats) {
        if (seat.free) blocks.push([`${coach.coach}/${seat.label}`]);
      }
      continue;
    }
    const byRow: Record<number, typeof seats> = {};
    for (const seat of seats) {
      (byRow[seat.row] = byRow[seat.row] || []).push(seat);
    }
    for (const row of Object.keys(byRow)
      .map(Number)
      .sort((a, b) => a - b)) {
      const rowSeats = byRow[row];
      for (let start = 0; start + party <= rowSeats.length; start += 1) {
        const slice = rowSeats.slice(start, start + party);
        if (slice.every((seat) => seat.free)) {
          blocks.push(slice.map((seat) => `${coach.coach}/${seat.label}`));
        }
      }
    }
  }
  const seen = new Set<string>();
  return blocks.filter((block) => {
    const key = block.join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function splitSeat(full: string): { coach: string; seat: string } | null {
  const match = /^([A-Z]\d+)\/(\d+[A-Z])$/.exec(full);
  return match ? { coach: match[1], seat: match[2] } : null;
}

export default function Guide({ navigate }: { navigate: (to: string) => void }) {
  const {
    scenario,
    sessionId,
    user,
    lang,
    speak,
    stopSpeaking,
    speaking,
    ttsSupported,
    setActiveTripId,
    clock,
  } = useApp();

  const [step, setStep] = useState<StepId>('route');
  const [from, setFrom] = useState('BSR');
  const [to, setTo] = useState('ADI');
  const [date, setDate] = useState('2027-01-29');
  const [party, setParty] = useState(1);
  const [journey, setJourney] = useState<JourneyOption | null>(null);
  const [classId, setClassId] = useState<ClassId>('CC');
  const [journeys, setJourneys] = useState<JourneyOption[]>([]);
  const [trainBusy, setTrainBusy] = useState(false);
  const [trainError, setTrainError] = useState('');
  const [seatPlans, setSeatPlans] = useState<SeatPlan[]>([]);
  const [seatsBusy, setSeatsBusy] = useState(false);
  const [seatsError, setSeatsError] = useState('');
  const [seatRound, setSeatRound] = useState(0);

  const [pickupPlace, setPickupPlace] = useState(() => loadStopPlaces(user).pickup);
  const [dropoffPlace, setDropoffPlace] = useState(() => loadStopPlaces(user).dropoff);
  const [firstMileMode, setFirstMileMode] = useState<MileMode>('bus');
  const [lastMileMode, setLastMileMode] = useState<MileMode>('bus');
  const [schedulePickup, setSchedulePickup] = useState(false);
  const [leadMinutes, setLeadMinutes] = useState(30);
  const [confirmed, setConfirmed] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');

  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState<'llm' | 'rules' | 'local' | null>(null);
  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: 0,
      role: 'guide',
      text: 'Hello. I can book a ticket for you step by step. Tell me your route, date, passengers, train, class and seats, and I will fill in the rest.',
    },
  ]);

  const messageIdRef = useRef(1);
  const logRef = useRef<HTMLDivElement>(null);
  const searchKeyRef = useRef('');
  const holdKeyRef = useRef('hold_' + crypto.randomUUID());
  const bookKeyRef = useRef('bk_' + crypto.randomUUID());

  const dictation = useDictation({
    lang: lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : lang === 'gu' ? 'gu-IN' : 'en-IN',
    onFinal: (text) => setInput((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text)),
  });

  const say = (text: string) => {
    setMessages((prev) => [...prev, { id: messageIdRef.current++, role: 'guide', text }]);
  };

  const addUser = (text: string) => {
    setMessages((prev) => [...prev, { id: messageIdRef.current++, role: 'you', text }]);
  };

  const classMultiplier = useMemo(
    () => scenario?.classes?.find((entry) => entry.id === classId)?.fareMultiplier ?? (classId === 'EC' ? 2 : 1),
    [scenario, classId]
  );
  const railTotal = Math.round((journey?.railFare || 0) * classMultiplier * party);

  const prompt = useMemo(() => {
    switch (step) {
      case 'route':
        return 'Where are you travelling from and to? This demo can book Boisar, Surat and Ahmedabad. For example, Boisar to Ahmedabad on 29 January for two passengers.';
      case 'date':
        return `Which date works: ${DATES.map((entry) => entry.label).join(', ')}?`;
      case 'party':
        return 'How many passengers are travelling?';
      case 'train':
        return trainBusy
          ? 'Looking up trains for you now.'
          : `I found ${journeys.length} option${journeys.length === 1 ? '' : 's'}. Choose one, or say first, second, and so on.`;
      case 'class':
        return 'Choose Chair Car or Executive Chair Car. Chair Car is the standard fare; Executive Chair Car is twice the fare.';
      case 'seats':
        return seatsBusy
          ? 'Checking seat availability.'
          : `I suggest ${seatPlans.map((plan) => plan.picks.map((pick) => `${pick.coach} seat ${pick.seat}`).join(', ')).filter(Boolean).join(' and ') || 'seats once availability loads'}. Say accept, or choose different seats.`;
      case 'stops':
        return `Confirm your pickup near ${stationName(from)} and drop-off near ${stationName(to)}. You can also say bus or cab for the first and last mile.`;
      case 'review':
        return 'Review the booking. Tick the confirmation box, then pay with demo money to finish.';
      default:
        return '';
    }
  }, [step, trainBusy, journeys.length, seatsBusy, seatPlans, from, to]);

  const stepIndex = STEPS.findIndex((entry) => entry.id === step);

  const resetBookingAfterChange = () => {
    setJourney(null);
    setJourneys([]);
    setTrainError('');
    setSeatPlans([]);
    setSeatRound(0);
    setConfirmed(false);
  };

  const chooseRoute = (nextFrom: string, nextTo: string) => {
    if (nextFrom === nextTo) return;
    setFrom(nextFrom);
    setTo(nextTo);
    resetBookingAfterChange();
  };

  const chooseDate = (next: string) => {
    setDate(next);
    resetBookingAfterChange();
  };

  const chooseParty = (next: number) => {
    setParty(Math.max(1, Math.min(6, next)));
    resetBookingAfterChange();
  };

  useEffect(() => {
    if (step !== 'train' || !from || !to || from === to) return;
    const key = `${from}|${to}|${date}|${party}`;
    if (searchKeyRef.current === key) return;
    searchKeyRef.current = key;
    let cancelled = false;
    setTrainBusy(true);
    setTrainError('');
    api
      .search({ from, to, date, mode: 'all', party, sort: 'time' })
      .then((res) => {
        if (cancelled) return;
        setJourneys(res.journeys || []);
        if (!res.journeys?.length) {
          setTrainError(
            `No trains match ${stationName(from)} to ${stationName(to)} on this date. Try another date or passenger count.`
          );
        }
      })
      .catch((error: any) => {
        if (!cancelled) {
          setJourneys([]);
          setTrainError(error?.message || 'Could not load trains. Try again.');
        }
      })
      .finally(() => {
        if (!cancelled) setTrainBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [step, from, to, date, party]);

  useEffect(() => {
    if (step !== 'seats' || !journey) return;
    let cancelled = false;
    setSeatsBusy(true);
    setSeatsError('');
    setSeatPlans([]);
    Promise.all(
      journey.legs.map((leg, legIndex) =>
        api
          .seats(leg.serviceId, leg.from, leg.to, date, classId)
          .then((res) => ({ leg, legIndex, res }))
      )
    )
      .then((rows) => {
        if (cancelled) return;
        const plans: SeatPlan[] = rows.map(({ leg, legIndex, res }) => {
          const blocks = candidateSeatBlocks(
            res.availability,
            party,
            scenario?.defaultSeat || 'C2/12A'
          );
          const chosen = blocks.length ? blocks[seatRound % blocks.length] : [];
          const picks: StoredSeat[] = chosen
            .map((full) => {
              const parts = splitSeat(full);
              if (!parts) return null;
              return {
                legIndex,
                serviceId: leg.serviceId,
                from: leg.from,
                to: leg.to,
                dep: leg.dep,
                arr: leg.arr,
                coach: parts.coach,
                seat: parts.seat,
                classId,
                segments: res.segments || [0],
                fare: leg.fare,
              };
            })
            .filter(Boolean) as StoredSeat[];
          return {
            legIndex,
            serviceId: leg.serviceId,
            from: leg.from,
            to: leg.to,
            dep: leg.dep,
            arr: leg.arr,
            picks,
          };
        });
        setSeatPlans(plans);
        if (plans.some((plan) => plan.picks.length < party)) {
          setSeatsError(
            `Only ${Math.min(...plans.map((plan) => plan.picks.length))} seats could be suggested together in ${classId}. Try another class, train or passenger count.`
          );
        }
      })
      .catch((error: any) => {
        if (!cancelled) setSeatsError(error?.message || 'Seat availability is unavailable.');
      })
      .finally(() => {
        if (!cancelled) setSeatsBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [step, journey, date, classId, party, seatRound, scenario?.defaultSeat]);

  const sharedSeats = useMemo(() => seatPlans.flatMap((plan) => plan.picks), [seatPlans]);
  const seatsComplete =
    seatPlans.length > 0 && seatPlans.every((plan) => plan.picks.length === party);

  const syncSharedState = () => {
    if (!journey) return;
    try {
      sessionStorage.setItem('mahsr_selected_journey', JSON.stringify(journey));
      sessionStorage.setItem('mahsr_party', String(party));
      sessionStorage.setItem('mahsr_date', date);
      sessionStorage.setItem('mahsr_search_date', date);
      sessionStorage.setItem('mahsr_first_mile', firstMileMode === 'station' ? 'station' : firstMileMode);
      sessionStorage.setItem('mahsr_last_mile', lastMileMode === 'none' ? 'none' : lastMileMode);
      sessionStorage.setItem('mahsr_pickup_place', pickupPlace);
      sessionStorage.setItem('mahsr_dropoff_place', dropoffPlace);
      sessionStorage.setItem('mahsr_passenger_name', user?.name || 'Demo passenger');
      sessionStorage.setItem(
        'mahsr_class_by_leg',
        JSON.stringify(Object.fromEntries(journey.legs.map((_, index) => [index, classId])))
      );
      if (sharedSeats.length > 0) {
        sessionStorage.setItem('mahsr_seats', JSON.stringify(sharedSeats));
        sessionStorage.setItem('mahsr_seat', `${sharedSeats[0].coach}/${sharedSeats[0].seat}`);
      }
    } catch {
      // Session storage can be unavailable; the wizard still books directly.
    }
  };

  const goTo = (next: StepId) => {
    if (next === 'train' && from === to) return;
    if (next === 'review') syncSharedState();
    setStep(next);
  };

  const pickJourney = (option: JourneyOption) => {
    setJourney(option);
    setSeatPlans([]);
    setSeatRound(0);
    setConfirmed(false);
    setStep('class');
  };

  const chooseClass = (next: ClassId) => {
    setClassId(next);
    setSeatPlans([]);
    setSeatRound(0);
    setConfirmed(false);
    setStep('seats');
  };

  const mileageText = (option: any, modeLabel: string) => {
    if (!option) return modeLabel;
    if (option.leaveBy) return `${modeLabel} · leave by ${option.leaveBy}`;
    if (option.homeArrival) return `${modeLabel} · home by ${option.homeArrival}`;
    return modeLabel;
  };

  const firstMileOption = journey?.firstMileOption;
  const lastMileOption = journey?.lastMileOption;

  const pickupScheduleTime =
    schedulePickup && (firstMileOption?.leaveBy || journey?.legs[0]?.dep)
      ? subtractMinutes(firstMileOption?.leaveBy || journey?.legs[0]?.dep, leadMinutes)
      : null;

  const payNow = async () => {
    if (!journey || !seatsComplete) {
      setPayError('Choose seats before paying.');
      return;
    }
    if (!confirmed) {
      setPayError('Tick the confirmation box to confirm this booking.');
      return;
    }
    setPaying(true);
    setPayError('');
    syncSharedState();
    try {
      const holdSpecs = sharedSeats.flatMap((pick) => {
        const leg = journey.legs.find((item) => item.serviceId === pick.serviceId);
        return (pick.segments.length ? pick.segments : [0]).map((segmentIndex) => ({
          serviceId: pick.serviceId,
          segmentIndex,
          coach: pick.coach,
          seat: pick.seat,
          classId,
          from: leg?.from,
          to: leg?.to,
          dep: leg?.dep,
          arr: leg?.arr,
        }));
      });
      const hold = await api.hold({
        journeyId: journey.journeyId || journey.legs.map((leg) => leg.serviceId).join('->'),
        revision: 1,
        seats: holdSpecs,
        ownerSession: sessionId,
        ttlMinutes: 10,
        idempotencyKey: holdKeyRef.current,
        date,
      });
      const passengers = Array.from({ length: party }, (_, index) => ({
        name: `${user?.name || 'Demo passenger'}${party > 1 ? ` (${index + 1})` : ''}`,
      }));
      const booking = await api.book({
        holdId: hold.holdId,
        ownerSession: sessionId,
        passengers,
        idempotencyKey: bookKeyRef.current,
        firstMileMode: firstMileMode === 'cab' ? 'cab' : firstMileMode === 'bus' ? 'bus' : undefined,
        lastMileMode: lastMileMode === 'cab' ? 'cab' : lastMileMode === 'bus' ? 'bus' : undefined,
      });
      setActiveTripId(booking.bookingId);
      setBookingOwner(booking.bookingId, user);
      const plan = {
        pickup: pickupPlace.trim(),
        dropoff: dropoffPlace.trim(),
        scheduleEnabled: schedulePickup,
        leadMinutes,
        pickupTime: pickupScheduleTime,
        savedAt: new Date().toISOString(),
      };
      saveStopPlaces(user, plan);
      saveBookingStops(booking.bookingId, plan);
      say(`Booking confirmed. Reference ${booking.bookingId.slice(0, 10)}. Opening your ticket now.`);
      navigate('/ticket/' + booking.bookingId);
    } catch (error: any) {
      const message = error?.message || 'Booking failed.';
      if (/conflict|taken|expired|not found/i.test(message)) {
        holdKeyRef.current = 'hold_' + crypto.randomUUID();
        bookKeyRef.current = 'bk_' + crypto.randomUUID();
      }
      setPayError(`${message} You can retry; duplicate bookings are prevented.`);
    } finally {
      setPaying(false);
    }
  };

  const handleAnswer = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    addUser(text);
    setInput('');
    setBusy(true);
    let parsed: ParsedFields = parseLocalAnswer(text);
    let spoken = '';
    try {
      const res = await api.guide({ query: text });
      setProvider(res.provider === 'rules' ? 'rules' : 'llm');
      parsed = { ...parsed, ...(res.parsedFields || {}) };
      spoken = (res.spoken || '').trim();
    } catch {
      setProvider('local');
      spoken = '';
    }

    if (step === 'route') {
      const validFrom =
        parsed.from && STATIONS.some((station) => station.code === parsed.from) ? parsed.from : null;
      const validTo =
        parsed.to && STATIONS.some((station) => station.code === parsed.to) ? parsed.to : null;
      if (validFrom) setFrom(validFrom);
      if (validTo) setTo(validTo);
      if (validFrom || validTo) resetBookingAfterChange();
      if ((parsed.from && !validFrom) || (parsed.to && !validTo)) {
        say('Only Boisar, Surat and Ahmedabad can be booked in this demo. Which of those should I use?');
      } else if (!validFrom && !validTo) {
        say('Tell me the two stations, for example Boisar to Ahmedabad.');
      } else if (validFrom && !validTo) {
        say(`Starting from ${stationName(validFrom)}. Where are you going?`);
      } else if (!validFrom && validTo) {
        say(`Going to ${stationName(validTo)}. Where are you travelling from?`);
      } else if (validFrom === validTo) {
        say('Origin and destination must be different. Which two stations should I use?');
      } else if (validFrom && validTo) {
        if (parsed.date) setDate(parsed.date);
        if (parsed.party) setParty(Math.max(1, Math.min(6, parsed.party)));
        if (parsed.classId === 'EC' || parsed.classId === 'CC') setClassId(parsed.classId);
        if (parsed.date && parsed.party) {
          setStep('train');
          say(`Got it: ${stationName(validFrom)} to ${stationName(validTo)}, ${parsed.date}, ${parsed.party} passenger(s). Looking up trains.`);
        } else if (parsed.date) {
          setStep('party');
          say(`Got it: ${stationName(validFrom)} to ${stationName(validTo)}. How many passengers?`);
        } else {
          setStep('date');
          say(`${stationName(validFrom)} to ${stationName(validTo)}. Which date?`);
        }
      }
    } else if (step === 'date') {
      if (parsed.date) {
        chooseDate(parsed.date);
        if (parsed.party) {
          chooseParty(parsed.party);
          setStep('train');
          say(`${parsed.date} for ${parsed.party} passenger(s). Looking up trains.`);
        } else {
          setStep('party');
          say(`${parsed.date} noted. How many passengers?`);
        }
      } else if (spoken) {
        say(spoken);
      } else {
        say('Please say 28, 29 or 30 January, or choose a date below.');
      }
    } else if (step === 'party') {
      if (parsed.party) {
        chooseParty(parsed.party);
        setStep('train');
        say(`${parsed.party} passenger(s). Looking up trains.`);
      } else if (spoken) {
        say(spoken);
      } else {
        say('How many passengers? You can say one to six, or choose below.');
      }
    } else if (step === 'train') {
      const indexMatch = /first|1st|^1$|option one/.test(text.toLowerCase())
        ? 0
        : /second|2nd|^2$|option two/.test(text.toLowerCase())
          ? 1
          : /third|3rd|^3$|option three/.test(text.toLowerCase())
            ? 2
            : /fourth|4th|^4$|option four/.test(text.toLowerCase())
              ? 3
              : -1;
      const option = indexMatch >= 0 ? journeys[indexMatch] : null;
      if (option) {
        pickJourney(option);
        say(`Selected ${option.legs.map((leg) => leg.serviceId).join(' to ')}. Choose a travel class.`);
      } else if (spoken) {
        say(spoken);
      } else {
        say('Say first, second, third or fourth to choose a train, or tap an option below.');
      }
    } else if (step === 'class') {
      const nextClass = parsed.classId === 'EC' || parsed.classId === 'CC' ? parsed.classId : null;
      if (nextClass) {
        chooseClass(nextClass);
        say(`${nextClass === 'EC' ? 'Executive Chair Car' : 'Chair Car'} selected. Checking seats.`);
      } else if (spoken) {
        say(spoken);
      } else {
        say('Say chair car or executive chair car, or choose below.');
      }
    } else if (step === 'seats') {
      const lower = text.toLowerCase();
      if (/accept|yes|ok|use these|suggested/.test(lower) && seatsComplete) {
        goTo('stops');
        say('Seats selected. Confirm pickup and drop-off next.');
      } else if (/next|other|different/.test(lower)) {
        setSeatRound((round) => round + 1);
        say('Trying another set of seats.');
      } else if (/map|choose myself|manual/.test(lower)) {
        syncSharedState();
        navigate('/seat');
      } else if (spoken) {
        say(spoken);
      } else {
        say('Say accept to use the suggested seats, or choose different seats.');
      }
    } else if (step === 'stops') {
      const lower = text.toLowerCase();
      if (lower.includes('cab') || lower.includes('taxi')) {
        setFirstMileMode('cab');
        say('First mile set to cab. Update the address fields if needed, then continue.');
      } else if (lower.includes('bus')) {
        setFirstMileMode('bus');
        say('First mile set to the demo local bus.');
      } else if (lower.includes('station') || lower.includes('already')) {
        setFirstMileMode('station');
        say('First mile set to already at the station.');
      } else if (lower.includes('confirm') || lower.includes('continue') || lower.includes('next')) {
        goTo('review');
        say('Review your booking, then pay with demo money.');
      } else {
        say('Edit the pickup and drop-off addresses below, choose bus or cab, then continue to review.');
      }
    } else if (step === 'review') {
      if (/confirm|yes|book|pay/.test(text.toLowerCase())) {
        setConfirmed(true);
        setPayError('');
        say('Confirmation ticked. Press Pay demo to finish the booking.');
      } else if (spoken) {
        say(spoken);
      } else {
        say('Tick the confirmation box below, then press Pay demo.');
      }
    }
    setBusy(false);
  };

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [messages]);

  const missingSeats = seatPlans.some((plan) => plan.picks.length < party);

  return (
    <div className="wrap guided-page">
      <header className="guided-head">
        <div>
          <span className="eyebrow">Voice guide</span>
          <h1>Book a ticket with the voice guide</h1>
          <p>
            Type or speak. I will ask only for what is missing, then hold seats and take a demo
            payment. Provider credentials stay on the server; rules keep working if the assistant or
            speech is unavailable.
          </p>
        </div>
        <div className="guided-head-meta">
          <span className="guided-chip">{provider === 'llm' ? 'LLM assisted' : provider === 'rules' ? 'Assistant rules' : provider === 'local' ? 'Built-in rules' : 'Ready'}</span>
          <span className="guided-chip">Simulated {clock} IST</span>
        </div>
      </header>

      <div className="guided-layout">
        <section className="panel guided-step" aria-labelledby="guided-step-title">
          <div className="panel-head">
            <div>
              <span className="eyebrow">Step {stepIndex + 1} of {STEPS.length}</span>
              <h2 id="guided-step-title">{STEPS[stepIndex]?.label}</h2>
            </div>
            {stepIndex > 0 && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => goTo(STEPS[stepIndex - 1].id)}
                disabled={paying}
              >
                Back
              </button>
            )}
          </div>

          <ol className="guided-progress" aria-label="Guided booking progress">
            {STEPS.map((entry, index) => (
              <li
                key={entry.id}
                className={index < stepIndex ? 'is-done' : undefined}
                aria-current={entry.id === step ? 'step' : undefined}
              >
                <span aria-hidden="true">{index < stepIndex ? '✓' : index + 1}</span>
                {entry.label}
              </li>
            ))}
          </ol>

          <div className="guided-prompt">
            <p role="status">{prompt}</p>
            <button
              type="button"
              className="btn-outline"
              onClick={() => (speaking ? stopSpeaking() : speak(prompt))}
              disabled={!ttsSupported}
            >
              {speaking ? 'Stop reading' : 'Read aloud'}
            </button>
            {!ttsSupported && <small>Speech playback is unavailable in this browser; the text prompt stays visible.</small>}
          </div>

          {step === 'route' && (
            <div className="guided-controls">
              <div className="guided-route">
                <label>
                  From
                  <select value={from} onChange={(event) => chooseRoute(event.target.value, to)}>
                    {STATIONS.map((station) => (
                      <option key={station.code} value={station.code}>
                        {station.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn-ghost"
                  aria-label="Swap origin and destination"
                  onClick={() => chooseRoute(to, from)}
                >
                  ⇄
                </button>
                <label>
                  To
                  <select value={to} onChange={(event) => chooseRoute(from, event.target.value)}>
                    {STATIONS.map((station) => (
                      <option key={station.code} value={station.code}>
                        {station.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="guided-note">
                Bullet services stop at Mumbai BKC, Boisar, Surat and Ahmedabad. Local trains cover
                the other corridor stations.
              </p>
              <button
                type="button"
                className="btn"
                disabled={from === to}
                onClick={() => goTo('date')}
              >
                Continue
              </button>
            </div>
          )}

          {step === 'date' && (
            <div className="guided-controls">
              <div className="guided-options">
                {DATES.map((entry) => (
                  <button
                    key={entry.value}
                    type="button"
                    className="booking-choice"
                    aria-pressed={date === entry.value}
                    onClick={() => chooseDate(entry.value)}
                  >
                    <strong>{entry.label}</strong>
                    <span>2027</span>
                  </button>
                ))}
              </div>
              <button type="button" className="btn" onClick={() => goTo('party')}>
                Continue
              </button>
            </div>
          )}

          {step === 'party' && (
            <div className="guided-controls">
              <div className="guided-options guided-options--compact">
                {[1, 2, 3, 4].map((count) => (
                  <button
                    key={count}
                    type="button"
                    className="booking-choice"
                    aria-pressed={party === count}
                    onClick={() => chooseParty(count)}
                  >
                    <strong>{count}</strong>
                    <span>{count === 1 ? 'passenger' : 'passengers'}</span>
                  </button>
                ))}
              </div>
              <button type="button" className="btn" onClick={() => goTo('train')}>
                Find trains
              </button>
            </div>
          )}

          {step === 'train' && (
            <div className="guided-controls">
              {trainBusy && <p role="status">Loading trains…</p>}
              {trainError && (
                <div className="status error" role="alert">
                  {trainError}
                  <button type="button" className="btn-outline guided-inline" onClick={() => { searchKeyRef.current = ''; setStep('route'); }}>
                    Change route
                  </button>
                </div>
              )}
              <div className="guided-trains">
                {journeys.map((option, index) => (
                  <button
                    key={option.journeyId || option.legs.map((leg) => leg.serviceId).join('->') || index}
                    type="button"
                    className="guided-train"
                    aria-pressed={journey?.journeyId === option.journeyId}
                    onClick={() => pickJourney(option)}
                  >
                    <span className="guided-train-index">{index + 1}</span>
                    <span>
                      <strong>
                        {option.legs.map((leg) => leg.serviceId).join(' → ')}
                        {option.changes > 0 ? ` · ${option.changes} change${option.changes > 1 ? 's' : ''}` : ' · Direct'}
                      </strong>
                      <small>
                        {option.legs.map((leg) => (leg.railType === 'bullet' ? 'Bullet' : 'Local')).join(' + ')}
                        {' · '}
                        {option.dep}–{option.arr} · ₹{option.railFare}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
              {!trainBusy && !trainError && journeys.length === 0 && (
                <p className="guided-note">No trains found. Change the route or date.</p>
              )}
            </div>
          )}

          {step === 'class' && (
            <div className="guided-controls">
              <div className="guided-options">
                {(scenario?.classes || [
                  { id: 'CC', name: 'Chair Car', fareMultiplier: 1 },
                  { id: 'EC', name: 'Executive Chair Car', fareMultiplier: 2 },
                ]).map((travelClass) => (
                  <button
                    key={travelClass.id}
                    type="button"
                    className="booking-choice"
                    aria-pressed={classId === travelClass.id}
                    onClick={() => chooseClass(travelClass.id as ClassId)}
                  >
                    <strong>{travelClass.name}</strong>
                    <span>{travelClass.id} · {travelClass.fareMultiplier}× fare</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 'seats' && (
            <div className="guided-controls">
              {seatsBusy && <p role="status">Checking seats…</p>}
              {seatsError && <p className="status warn" role="alert">{seatsError}</p>}
              {seatPlans.map((plan) => (
                <div key={plan.legIndex} className="guided-seat-plan">
                  <strong>
                    {plan.serviceId} · {stationName(plan.from)} to {stationName(plan.to)}
                  </strong>
                  <p>
                    {plan.picks.length
                      ? plan.picks.map((pick) => `${pick.coach} seat ${pick.seat}`).join(', ')
                      : 'No seats found'}
                  </p>
                </div>
              ))}
              <div className="guided-actions">
                <button
                  type="button"
                  className="btn"
                  disabled={seatsBusy || missingSeats || seatPlans.length === 0}
                  onClick={() => {
                    goTo('stops');
                    say('Seats selected. Confirm pickup and drop-off next.');
                  }}
                >
                  Use these seats
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setSeatRound((round) => round + 1)}
                  disabled={seatsBusy}
                >
                  Different seats
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    syncSharedState();
                    navigate('/seat');
                  }}
                >
                  Open full seat map
                </button>
              </div>
            </div>
          )}

          {step === 'stops' && (
            <div className="guided-controls">
              <div className="guided-stops">
                <label>
                  Pickup near {stationName(from)}
                  <input
                    value={pickupPlace}
                    onChange={(event) => setPickupPlace(event.target.value)}
                  />
                </label>
                <label>
                  Drop-off near {stationName(to)}
                  <input
                    value={dropoffPlace}
                    onChange={(event) => setDropoffPlace(event.target.value)}
                  />
                </label>
                <label>
                  To the station
                  <select value={firstMileMode} onChange={(event) => setFirstMileMode(event.target.value as MileMode)}>
                    <option value="bus">Local bus</option>
                    <option value="cab">Cab</option>
                    <option value="station">Already at the station</option>
                  </select>
                </label>
                <label>
                  From the station
                  <select value={lastMileMode} onChange={(event) => setLastMileMode(event.target.value as MileMode)}>
                    <option value="bus">Local bus</option>
                    <option value="cab">Cab</option>
                    <option value="none">Station arrival only</option>
                  </select>
                </label>
              </div>
              <dl className="guided-estimates">
                <div>
                  <dt>Estimated time to {stationName(from)}</dt>
                  <dd>{mileageText(firstMileOption, firstMileMode === 'station' ? 'At station' : firstMileMode === 'cab' ? 'Cab' : 'Local bus')}</dd>
                </div>
                <div>
                  <dt>Estimated time from {stationName(to)}</dt>
                  <dd>{mileageText(lastMileOption, lastMileMode === 'none' ? 'Station arrival only' : lastMileMode === 'cab' ? 'Cab' : 'Local bus')}</dd>
                </div>
              </dl>
              <label className="booking-checkbox">
                <input
                  type="checkbox"
                  checked={schedulePickup}
                  onChange={(event) => setSchedulePickup(event.target.checked)}
                />
                <span>Schedule the first-mile pickup in advance</span>
              </label>
              {schedulePickup && (
                <>
                  <label className="guided-select-inline">
                    Pickup
                    <select
                      value={leadMinutes}
                      onChange={(event) => setLeadMinutes(parseInt(event.target.value, 10))}
                    >
                      <option value={15}>15 minutes before leave-by</option>
                      <option value={30}>30 minutes before leave-by</option>
                      <option value={45}>45 minutes before leave-by</option>
                      <option value={60}>60 minutes before leave-by</option>
                    </select>
                  </label>
                  <p className="guided-note" role="status">
                    Demo confirmation: pickup at {pickupScheduleTime || 'the selected time'} — no
                    real vehicle is dispatched.
                  </p>
                </>
              )}
              <button
                type="button"
                className="btn"
                onClick={() => {
                  saveStopPlaces(user, { pickup: pickupPlace, dropoff: dropoffPlace });
                  goTo('review');
                  say('Review your booking, then pay with demo money.');
                }}
              >
                Continue to review
              </button>
            </div>
          )}

          {step === 'review' && journey && (
            <div className="guided-controls">
              <dl className="guided-review">
                <div>
                  <dt>Route</dt>
                  <dd>{stationName(from)} → {stationName(to)} · {date}</dd>
                </div>
                <div>
                  <dt>Train &amp; class</dt>
                  <dd>{journey.legs.map((leg) => leg.serviceId).join(' → ')} · {classId}</dd>
                </div>
                <div>
                  <dt>Seats</dt>
                  <dd>
                    {seatPlans
                      .map((plan) => `${plan.serviceId}: ${plan.picks.map((pick) => `${pick.coach}/${pick.seat}`).join(', ')}`)
                      .join(' · ')}
                  </dd>
                </div>
                <div>
                  <dt>Pickup / drop-off</dt>
                  <dd>{pickupPlace} → {dropoffPlace}</dd>
                </div>
                {schedulePickup && pickupScheduleTime && (
                  <div>
                    <dt>Scheduled pickup (demo)</dt>
                    <dd>{pickupScheduleTime}</dd>
                  </div>
                )}
                <div>
                  <dt>Rail fare</dt>
                  <dd>₹{railTotal} for {party} passenger(s) · demo payment only</dd>
                </div>
              </dl>
              {payError && <p className="status error" role="alert">{payError}</p>}
              <label className="booking-checkbox">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />
                <span>
                  I confirm these passengers, seats and fare, and understand this is a demo payment
                  with no real money.
                </span>
              </label>
              <div className="guided-actions">
                <button type="button" className="btn" disabled={paying} onClick={() => void payNow()}>
                  {paying ? 'Confirming…' : `Pay ₹${railTotal} (demo)`}
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => {
                    syncSharedState();
                    navigate('/review');
                  }}
                >
                  Open standard review
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="panel guided-chat" aria-labelledby="guided-chat-title">
          <div className="panel-head">
            <div>
              <span className="eyebrow">Conversation</span>
              <h2 id="guided-chat-title">Ask or answer in words</h2>
            </div>
            {provider && (
              <span className="guided-chip" title="Where the latest reply came from">
                {provider === 'llm' ? 'LLM' : provider === 'rules' ? 'Rules' : 'Local'}
              </span>
            )}
          </div>

          <div className="guided-log" ref={logRef} role="log" aria-live="polite">
            {messages.map((message) => (
              <div key={message.id} className={`guided-message is-${message.role}`}>
                <span className="guided-message-label">{message.role === 'you' ? 'You' : 'Guide'}</span>
                <p>{message.text}</p>
              </div>
            ))}
          </div>

          <form
            className="guided-form"
            onSubmit={(event) => {
              event.preventDefault();
              void handleAnswer(input);
            }}
          >
            <label htmlFor="guided-answer">Your answer</label>
            <div className="guided-input-row">
              <input
                id="guided-answer"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder={step === 'route' ? 'Boisar to Ahmedabad on 29 Jan for 2 people' : 'Type or dictate your answer'}
                disabled={busy || paying}
              />
              <button type="submit" className="btn" disabled={busy || paying || !input.trim()}>
                {busy ? 'Thinking…' : 'Send'}
              </button>
            </div>
            <div className="guided-form-tools">
              <button
                type="button"
                className={`btn-outline${dictation.listening ? ' is-listening' : ''}`}
                onClick={() => (dictation.listening ? dictation.stop() : dictation.start())}
                aria-pressed={dictation.listening}
              >
                {dictation.listening ? 'Stop dictation' : 'Dictate answer'}
              </button>
              {!dictation.supported && (
                <span className="guided-note">Voice dictation is unavailable in this browser. Typing still works.</span>
              )}
            </div>
            {dictation.message && (
              <p className="guided-note" role="status">{dictation.message}</p>
            )}
            {provider === 'local' && (
              <p className="guided-note" role="status">
                The assistant service is unavailable. Built-in rules are still guiding the booking.
              </p>
            )}
          </form>
        </section>
      </div>
    </div>
  );
}
