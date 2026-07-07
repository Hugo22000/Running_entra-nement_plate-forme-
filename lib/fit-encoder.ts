// Encodeur .FIT (format binaire Garmin) fait maison, sans dépendance externe.
//
// Implémente le sous-ensemble du protocole FIT nécessaire pour produire un
// fichier "workout" (séance structurée) important dans Garmin Connect :
// - en-tête de fichier FIT
// - messages de définition + données pour file_id / workout / workout_step
// - CRC-16 FIT
//
// Attention : ce fichier a été écrit à partir de la mémoire du protocole FIT
// (SDK Garmin non consulté en direct dans cet environnement). La structure du
// conteneur (en-tête, définitions, CRC) suit fidèlement le format documenté.
// Les champs les plus exposés au risque d'erreur sont les enums
// `duration_type` / `target_type` / `intensity` et l'encodage des allures
// cibles (`custom_target_value_low/high`). À vérifier par un import réel dans
// Garmin Connect avant usage en production ; en cas de rejet, ce sont les
// premiers champs à corriger.

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31, 0, 0, 0);

const BASE_TYPE = {
  enum: { value: 0x00, size: 1 },
  uint8: { value: 0x02, size: 1 },
  uint16: { value: 0x84, size: 2 },
  uint32: { value: 0x86, size: 4 },
} as const;

const GLOBAL_MESSAGE = {
  file_id: 0,
  workout: 26,
  workout_step: 27,
} as const;

const DURATION_TYPE = {
  time: 0,
  distance: 1,
  open: 5,
  repeat_until_steps_cmplt: 6,
} as const;

const TARGET_TYPE = {
  speed: 0,
  open: 2,
} as const;

const INTENSITY = {
  active: 0,
  rest: 1,
  warmup: 2,
  cooldown: 3,
} as const;

const STRING_FIELD_LEN = 16;

class ByteWriter {
  private chunks: number[] = [];

  writeUInt8(value: number) {
    this.chunks.push(value & 0xff);
  }

  writeUInt16LE(value: number) {
    this.chunks.push(value & 0xff, (value >>> 8) & 0xff);
  }

  writeUInt32LE(value: number) {
    this.chunks.push(
      value & 0xff,
      (value >>> 8) & 0xff,
      (value >>> 16) & 0xff,
      (value >>> 24) & 0xff
    );
  }

  writeFixedString(value: string, length: number) {
    const bytes = new TextEncoder().encode(value);
    for (let i = 0; i < length; i++) {
      this.chunks.push(i < bytes.length && i < length - 1 ? bytes[i] : 0);
    }
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.chunks);
  }

  get length() {
    return this.chunks.length;
  }
}

// Table de CRC-16 FIT (algorithme documenté par le FIT SDK).
const CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001,
  0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
];

function crc16Update(crc: number, byte: number): number {
  let tmp = CRC_TABLE[crc & 0xf];
  crc = (crc >> 4) & 0x0fff;
  crc = crc ^ tmp ^ CRC_TABLE[byte & 0xf];

  tmp = CRC_TABLE[crc & 0xf];
  crc = (crc >> 4) & 0x0fff;
  crc = crc ^ tmp ^ CRC_TABLE[(byte >> 4) & 0xf];

  return crc & 0xffff;
}

function computeCrc(bytes: Uint8Array): number {
  let crc = 0;
  for (const byte of bytes) {
    crc = crc16Update(crc, byte);
  }
  return crc;
}

type FieldType = keyof typeof BASE_TYPE | "string";

interface FieldDef {
  num: number;
  type: FieldType;
  size?: number; // requis pour "string"
}

function writeDefinitionMessage(
  writer: ByteWriter,
  localMsgType: number,
  globalMsgNum: number,
  fields: FieldDef[]
) {
  writer.writeUInt8(0x40 | localMsgType); // header: bit6 = definition message
  writer.writeUInt8(0); // reserved
  writer.writeUInt8(0); // architecture: little endian
  writer.writeUInt16LE(globalMsgNum);
  writer.writeUInt8(fields.length);
  for (const field of fields) {
    const size = field.type === "string" ? (field.size ?? STRING_FIELD_LEN) : BASE_TYPE[field.type].size;
    const baseType = field.type === "string" ? 0x07 : BASE_TYPE[field.type].value;
    writer.writeUInt8(field.num);
    writer.writeUInt8(size);
    writer.writeUInt8(baseType);
  }
}

function writeDataMessageHeader(writer: ByteWriter, localMsgType: number) {
  writer.writeUInt8(0x00 | localMsgType);
}

export interface FitStep {
  name: string;
  durationType: keyof typeof DURATION_TYPE;
  durationValue: number;
  targetType: keyof typeof TARGET_TYPE;
  targetValue?: number;
  targetLowSpeedMps?: number;
  targetHighSpeedMps?: number;
  intensity: keyof typeof INTENSITY;
}

export interface FitWorkoutOptions {
  name: string;
  steps: FitStep[];
}

const WORKOUT_STEP_FIELDS: FieldDef[] = [
  { num: 254, type: "uint16" }, // message_index
  { num: 0, type: "string", size: STRING_FIELD_LEN }, // wkt_step_name
  { num: 1, type: "enum" }, // duration_type
  { num: 2, type: "uint32" }, // duration_value
  { num: 3, type: "enum" }, // target_type
  { num: 4, type: "uint32" }, // target_value
  { num: 5, type: "uint32" }, // custom_target_value_low
  { num: 6, type: "uint32" }, // custom_target_value_high
  { num: 7, type: "enum" }, // intensity
];

function speedToCustomTarget(speedMps: number): number {
  return Math.round(speedMps * 1000);
}

/**
 * Construit le corps binaire (messages de définition + données) d'un fichier
 * FIT de type "workout" à partir d'une liste d'étapes.
 */
function encodeWorkoutData(options: FitWorkoutOptions): Uint8Array {
  const writer = new ByteWriter();
  const nowSec = Math.floor((Date.now() - FIT_EPOCH_MS) / 1000);

  // Local message 0 : file_id
  writeDefinitionMessage(writer, 0, GLOBAL_MESSAGE.file_id, [
    { num: 0, type: "enum" }, // type
    { num: 1, type: "uint16" }, // manufacturer
    { num: 2, type: "uint16" }, // product
    { num: 3, type: "uint32" }, // serial_number
    { num: 4, type: "uint32" }, // time_created
  ]);
  writeDataMessageHeader(writer, 0);
  writer.writeUInt8(5); // type = workout
  writer.writeUInt16LE(255); // manufacturer = development
  writer.writeUInt16LE(0); // product
  writer.writeUInt32LE(1); // serial_number
  writer.writeUInt32LE(nowSec); // time_created

  // Local message 1 : workout
  writeDefinitionMessage(writer, 1, GLOBAL_MESSAGE.workout, [
    { num: 4, type: "enum" }, // sport
    { num: 5, type: "uint32" }, // capabilities
    { num: 6, type: "uint16" }, // num_valid_steps
    { num: 8, type: "string", size: STRING_FIELD_LEN }, // wkt_name
  ]);
  writeDataMessageHeader(writer, 1);
  writer.writeUInt8(1); // sport = running
  writer.writeUInt32LE(0); // capabilities
  writer.writeUInt16LE(options.steps.length);
  writer.writeFixedString(options.name, STRING_FIELD_LEN);

  // Local message 2 : workout_step (définition unique, réutilisée pour chaque étape)
  writeDefinitionMessage(writer, 2, GLOBAL_MESSAGE.workout_step, WORKOUT_STEP_FIELDS);

  options.steps.forEach((step, index) => {
    writeDataMessageHeader(writer, 2);
    writer.writeUInt16LE(index); // message_index
    writer.writeFixedString(step.name, STRING_FIELD_LEN);
    writer.writeUInt8(DURATION_TYPE[step.durationType]);
    writer.writeUInt32LE(step.durationValue);
    writer.writeUInt8(TARGET_TYPE[step.targetType]);
    writer.writeUInt32LE(step.targetValue ?? 0);
    writer.writeUInt32LE(
      step.targetLowSpeedMps !== undefined ? speedToCustomTarget(step.targetLowSpeedMps) : 0
    );
    writer.writeUInt32LE(
      step.targetHighSpeedMps !== undefined ? speedToCustomTarget(step.targetHighSpeedMps) : 0
    );
    writer.writeUInt8(INTENSITY[step.intensity]);
  });

  return writer.toUint8Array();
}

/**
 * Génère un fichier .FIT complet (en-tête + données + CRC) pour une séance
 * structurée, prêt à être importé manuellement dans Garmin Connect.
 */
export function encodeWorkoutFit(options: FitWorkoutOptions): Uint8Array {
  const data = encodeWorkoutData(options);

  const header = new ByteWriter();
  header.writeUInt8(12); // header size
  header.writeUInt8(0x10); // protocol version 1.0
  header.writeUInt16LE(2132); // profile version (informatif)
  header.writeUInt32LE(data.length); // data size
  header.writeUInt8(0x2e); // '.'
  header.writeUInt8(0x46); // 'F'
  header.writeUInt8(0x49); // 'I'
  header.writeUInt8(0x54); // 'T'

  const headerBytes = header.toUint8Array();
  const withoutCrc = new Uint8Array(headerBytes.length + data.length);
  withoutCrc.set(headerBytes, 0);
  withoutCrc.set(data, headerBytes.length);

  const crc = computeCrc(withoutCrc);

  const file = new Uint8Array(withoutCrc.length + 2);
  file.set(withoutCrc, 0);
  file[withoutCrc.length] = crc & 0xff;
  file[withoutCrc.length + 1] = (crc >>> 8) & 0xff;

  return file;
}

function paceRangeToSpeed(pace?: { min: number; max: number }) {
  if (!pace) return {};
  // allure la plus rapide (min sec/km) => vitesse la plus haute
  return {
    targetLowSpeedMps: 1000 / pace.max,
    targetHighSpeedMps: 1000 / pace.min,
  };
}

interface PlanStep {
  label: string;
  distanceKm?: number;
  repeats?: number;
  workDistanceKm?: number;
  recoveryDurationSec?: number;
  targetPaceSecPerKm?: { min: number; max: number };
}

function intensityForLabel(label: string): keyof typeof INTENSITY {
  const normalized = label.toLowerCase();
  if (normalized.includes("échauffement") || normalized.includes("echauffement")) return "warmup";
  if (normalized.includes("retour au calme")) return "cooldown";
  return "active";
}

/**
 * Convertit les étapes JSON produites par `lib/plan-generator.mjs` en étapes
 * FIT prêtes à encoder. Les blocs de fractionné (steps avec `repeats`) sont
 * traduits en 3 étapes FIT (travail / récupération / répétition), qui est la
 * structure standard pour les intervalles sur les montres Garmin.
 */
export function planStepsToFitSteps(steps: PlanStep[]): FitStep[] {
  const fitSteps: FitStep[] = [];

  for (const step of steps) {
    if (typeof step.distanceKm === "number") {
      fitSteps.push({
        name: step.label,
        durationType: "distance",
        durationValue: Math.round(step.distanceKm * 100000), // cm
        targetType: step.targetPaceSecPerKm ? "speed" : "open",
        intensity: intensityForLabel(step.label),
        ...paceRangeToSpeed(step.targetPaceSecPerKm),
      });
      continue;
    }

    if (typeof step.repeats === "number" && step.workDistanceKm && step.recoveryDurationSec) {
      const workStepIndex = fitSteps.length;

      fitSteps.push({
        name: step.label,
        durationType: "distance",
        durationValue: Math.round(step.workDistanceKm * 100000),
        targetType: step.targetPaceSecPerKm ? "speed" : "open",
        intensity: "active",
        ...paceRangeToSpeed(step.targetPaceSecPerKm),
      });

      fitSteps.push({
        name: "Récupération",
        durationType: "time",
        durationValue: step.recoveryDurationSec * 1000, // ms
        targetType: "open",
        intensity: "rest",
      });

      fitSteps.push({
        name: `Répéter x${step.repeats}`,
        durationType: "repeat_until_steps_cmplt",
        durationValue: workStepIndex,
        targetType: "open",
        targetValue: step.repeats,
        intensity: "active",
      });
    }
  }

  return fitSteps;
}
