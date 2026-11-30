/**
 * Simple checks a tenant can try before reporting a repair. A fixed list, no AI.
 * Each problem maps to an existing ticket category; emergencies skip the tips.
 */
export interface FaultProblem {
  key: string;
  label: string;
  category: string;
  /** Shown instead of tips, with the report form still available. */
  emergency?: { message: string; phone?: string };
  tips: string[];
  /** Suggested summary for the ticket if the tips don't help. */
  summary: string;
}

export const FAULT_PROBLEMS: FaultProblem[] = [
  {
    key: "gas_smell",
    label: "I can smell gas",
    category: "heating",
    emergency: {
      message:
        "Leave the property, don't use light switches or flames, open doors and windows if it's safe, and turn off the gas at the meter. Then call the National Gas Emergency line straight away. Tell us afterwards using the form below.",
      phone: "0800 111 999",
    },
    tips: [],
    summary: "Smell of gas",
  },
  {
    key: "no_heating",
    label: "No heating or hot water",
    category: "heating",
    tips: [
      "Check the boiler pressure gauge. If it's below 1 bar, top it up to about 1.5 using the filling loop (the boiler manual shows how).",
      "Press the reset button on the boiler and wait a few minutes.",
      "Check the thermostat is turned up and the timer or programmer is set to on.",
      "If you have a prepayment meter, check there's credit on the gas and electricity.",
      "In freezing weather, the pipe out of the boiler can freeze. Pouring warm (not boiling) water over the white plastic pipe outside can clear it.",
    ],
    summary: "No heating or hot water",
  },
  {
    key: "no_power",
    label: "No power or a trip switch keeps going",
    category: "electrical",
    tips: [
      "Check the fuse box (consumer unit). If a switch has flipped down, unplug everything on that circuit and flip it back up.",
      "Plug things back in one at a time. If it trips again on one appliance, that appliance is the problem.",
      "If the whole street is dark, it's a power cut. Call 105 to report it.",
      "If you have a prepayment meter, check there's credit.",
    ],
    summary: "No power or trip switch keeps tripping",
  },
  {
    key: "leak",
    label: "Water leak",
    category: "plumbing",
    emergency: {
      message:
        "If water is pouring through a ceiling or near electrics, turn off the water at the stopcock (often under the kitchen sink) and keep clear of wet sockets and lights. Report it below and mark it as urgent.",
    },
    tips: [
      "Turn off the isolation valve on the pipe to the leaking tap, toilet or appliance (turn the screw a quarter turn with a flat screwdriver).",
      "For a small drip, put a bowl or towel under it and report it below.",
      "Check the leak isn't from a washing machine or dishwasher hose that has come loose.",
    ],
    summary: "Water leak",
  },
  {
    key: "blocked",
    label: "Blocked sink, bath, shower or toilet",
    category: "plumbing",
    tips: [
      "Use a plunger. For a sink, cover the overflow hole with a wet cloth first so the plunger can build pressure.",
      "Pour a kettle of hot (not boiling) water with washing-up liquid down a greasy sink.",
      "Clear hair from the bath or shower plughole.",
      "Only toilet paper should go down the toilet. Wet wipes and sanitary items are the most common cause of blockages, and repairs caused by them may be charged to you.",
    ],
    summary: "Blocked drain",
  },
  {
    key: "damp",
    label: "Damp, condensation or mould",
    category: "damp_mould",
    tips: [
      "Wipe condensation off windows each morning and open them for 10 minutes.",
      "Use extractor fans while cooking and showering, and keep lids on pans.",
      "Dry clothes outside or in a room with the window open, not on radiators.",
      "Keep furniture a few centimetres away from outside walls.",
      "If mould keeps coming back, or there's a damp patch, please report it. We must look into damp and mould quickly by law.",
    ],
    summary: "Damp or mould",
  },
  {
    key: "appliance",
    label: "Appliance not working",
    category: "appliance",
    tips: [
      "Check it's plugged in and switched on at the wall, and try another socket.",
      "Check the fuse box for a tripped switch.",
      "For a washing machine, clean the filter (usually behind a small flap at the bottom front).",
      "For a fridge or freezer, check the temperature dial hasn't been turned off.",
    ],
    summary: "Appliance not working",
  },
  {
    key: "doors",
    label: "Doors, windows or locks",
    category: "structural",
    emergency: {
      message:
        "If you can't secure the property (a broken front door, lock or ground-floor window), report it now and mark it as urgent.",
    },
    tips: [
      "If a uPVC door won't lock, lift the handle fully up before turning the key.",
      "A sticking window or door can often be freed by cleaning the runners and hinges.",
    ],
    summary: "Problem with a door, window or lock",
  },
  {
    key: "alarm",
    label: "Smoke or carbon monoxide alarm beeping",
    category: "electrical",
    emergency: {
      message:
        "If a carbon monoxide alarm is sounding, open windows, turn off gas appliances, leave the property and call 0800 111 999.",
      phone: "0800 111 999",
    },
    tips: [
      "A short chirp every minute usually means the battery is low. Replace it if you can reach it safely.",
      "Press the test button to reset it. Steam from a shower or cooking can set off smoke alarms.",
    ],
    summary: "Smoke or CO alarm problem",
  },
  {
    key: "other",
    label: "Something else",
    category: "general",
    tips: [],
    summary: "",
  },
];

export function findFaultProblem(key: string | null | undefined): FaultProblem | undefined {
  return FAULT_PROBLEMS.find((p) => p.key === key);
}
