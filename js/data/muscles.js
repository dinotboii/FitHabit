// Muscles on the 3D model. `view` is the side the model turns to when the muscle is picked from the list.

export const REGIONS = ["Shoulders", "Chest", "Arms", "Core", "Back", "Hips & glutes", "Legs"];

export const MUSCLES = [
  { id: "delt-front", name: "Front delts", latin: "Anterior deltoid", region: "Shoulders", view: "front",
    about: "Lifts your arm forward and helps in every pressing movement." },
  { id: "delt-side", name: "Side delts", latin: "Lateral deltoid", region: "Shoulders", view: "side",
    about: "Raises your arm out to the side and gives your shoulders their width." },
  { id: "delt-rear", name: "Rear delts", latin: "Posterior deltoid", region: "Shoulders", view: "back",
    about: "Pulls your arm back. Training it balances out pressing and helps posture." },

  { id: "chest-upper", name: "Upper chest", latin: "Pectoralis major, clavicular head", region: "Chest", view: "front",
    about: "Pushes your arms forward and upward, like in an incline press." },
  { id: "chest-mid", name: "Mid & lower chest", latin: "Pectoralis major, sternal head", region: "Chest", view: "front",
    about: "Your main pushing muscle. It brings your arms across and in front of your body." },

  { id: "biceps", name: "Biceps", latin: "Biceps brachii", region: "Arms", view: "front",
    about: "Bends your elbow and turns your palm up." },
  { id: "brachialis", name: "Brachialis", latin: "Brachialis", region: "Arms", view: "side",
    about: "Sits under the biceps and is the strongest elbow flexor. Makes your arm look thicker from the side." },
  { id: "triceps", name: "Triceps", latin: "Triceps brachii", region: "Arms", view: "back",
    about: "Straightens your elbow. Makes up about two-thirds of your upper arm." },
  { id: "forearm-flexors", name: "Forearm flexors", latin: "Wrist & finger flexors", region: "Arms", view: "front",
    about: "Close your hand and curl your wrist. They decide your grip strength." },
  { id: "forearm-extensors", name: "Forearm extensors", latin: "Brachioradialis & wrist extensors", region: "Arms", view: "back",
    about: "Open your hand, lift the back of your wrist, and help bend the elbow with a thumbs-up grip." },

  { id: "abs", name: "Abs", latin: "Rectus abdominis", region: "Core", view: "front",
    about: "Curls your ribs toward your hips and keeps your trunk stiff when you lift." },
  { id: "obliques", name: "Obliques", latin: "External & internal obliques", region: "Core", view: "side",
    about: "Twist and bend your trunk, and stop it twisting when it shouldn't." },
  { id: "serratus", name: "Serratus anterior", latin: "Serratus anterior", region: "Core", view: "side",
    about: "Holds your shoulder blades against your ribs and helps you reach overhead." },

  { id: "traps-upper", name: "Upper traps", latin: "Trapezius, upper fibres", region: "Back", view: "back",
    about: "Shrug your shoulders up and support your neck." },
  { id: "traps-mid", name: "Mid traps & rhomboids", latin: "Trapezius (middle) & rhomboids", region: "Back", view: "back",
    about: "Squeeze your shoulder blades together. Key for rows and good posture." },
  { id: "traps-lower", name: "Lower traps", latin: "Trapezius, lower fibres", region: "Back", view: "back",
    about: "Pull your shoulder blades down and keep your shoulders healthy when reaching overhead." },
  { id: "lats", name: "Lats", latin: "Latissimus dorsi", region: "Back", view: "back",
    about: "Pull your arms down and back. Your biggest back muscle, and the source of the V-shape." },
  { id: "teres", name: "Teres major", latin: "Teres major", region: "Back", view: "back",
    about: "The lats' little helper, pulling your arm down and in." },
  { id: "rotator", name: "Rotator cuff", latin: "Infraspinatus & teres minor", region: "Back", view: "back",
    about: "Rotates your arm outward and keeps the shoulder joint centred. Small, but key for healthy shoulders." },
  { id: "lower-back", name: "Lower back", latin: "Erector spinae", region: "Back", view: "back",
    about: "Keeps your spine upright and straight when you bend and lift." },

  { id: "glute-max", name: "Glutes", latin: "Gluteus maximus", region: "Hips & glutes", view: "back",
    about: "Extends your hips. Your most powerful muscle, used for standing up, sprinting and jumping." },
  { id: "glute-med", name: "Side glutes", latin: "Gluteus medius", region: "Hips & glutes", view: "side",
    about: "Keeps your hips level when you walk, run or stand on one leg." },
  { id: "adductors", name: "Adductors", latin: "Inner thigh group", region: "Hips & glutes", view: "front",
    about: "Pull your legs together and steady your hips in squats and lunges." },
  { id: "hip-flexors", name: "Hip flexors", latin: "Iliopsoas & tensor fasciae latae", region: "Hips & glutes", view: "front",
    about: "Lift your knees, as in running, climbing stairs and leg raises." },

  { id: "quads-rf", name: "Rectus femoris", latin: "Quadriceps, centre", region: "Legs", view: "front",
    about: "The middle quad. It crosses both hip and knee, so it kicks and lifts the knee." },
  { id: "quads-vl", name: "Outer quad", latin: "Vastus lateralis", region: "Legs", view: "front",
    about: "The biggest quad, on the outside of the thigh. Straightens your knee." },
  { id: "quads-vm", name: "Inner quad (teardrop)", latin: "Vastus medialis", region: "Legs", view: "front",
    about: "The teardrop above your knee. Helps your kneecap track straight." },
  { id: "hamstrings-bf", name: "Outer hamstring", latin: "Biceps femoris", region: "Legs", view: "back",
    about: "Bends your knee and extends your hip, on the outer back of the thigh." },
  { id: "hamstrings-st", name: "Inner hamstrings", latin: "Semitendinosus & semimembranosus", region: "Legs", view: "back",
    about: "Bend your knee and extend your hip, on the inner back of the thigh." },
  { id: "calves-gastro", name: "Calves", latin: "Gastrocnemius", region: "Legs", view: "back",
    about: "Point your foot and push you off the ground, mostly with a straight knee." },
  { id: "calves-soleus", name: "Soleus", latin: "Soleus", region: "Legs", view: "back",
    about: "The deep calf muscle. Works hardest with a bent knee and powers every step you walk." },
  { id: "tibialis", name: "Shin", latin: "Tibialis anterior", region: "Legs", view: "front",
    about: "Lifts your toes, guards against shin splints and helps you balance." },
];

export function muscleById(id) {
  return MUSCLES.find((m) => m.id === id);
}
