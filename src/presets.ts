export const PRESETS = [['button_865', 'Challenge 1'], ['button_869', 'Challenge 2'], ['button_873', 'Challenge X'], ...['SUDDEN DEATH', 'STONESKIN', 'ICE', 'DECAY', 'BOUNCE', 'NO FALLING', 'FALLING DEATH', 'VIRUS', 'POWER SHIELD', 'JINX', 'POISON', 'INVISIBLE', 'BLACKOUT', 'JUGGLE', 'MIRROR', 'UPSIDEDOWN', 'DARK FIGHTING', 'ENDURANCE', 'JUGGLE 2', 'FINAL TESTAMENT'].map((name, i) => ['button_' + [877, 891, 901, 905, 909, 913, 917, 921, 925, 929, 933, 937, 941, 945, 949, 953, 957, 961, 965, 969][i], `${i + 1}. ${name}`])] as [string, string][];

const PASSWORDS = ['ONECHANCE', 'ROCKHARD', 'ICERINK', 'NOTIME', 'BUNNYHOP', 'TRAMPOLINE', 'THATSDEEP', 'GOTFLU', 'BLOCKTHIS', 'JINQUES', 'MUSTBEIVY', 'CANYOUSEEME', 'BLOWNFUSE', 'HIGHKICK', 'RORRIM', 'GETMEDOWN', 'TOODARK', 'OUTLAST', 'ICANFLY', 'DARKFIRE', 'MISFATE'];
export function passwordPreset(value: string) {
  const index = PASSWORDS.indexOf(value.trim().toUpperCase());
  return index < 0 ? null : PRESETS[index === 20 ? 2 : index + 3];
}
