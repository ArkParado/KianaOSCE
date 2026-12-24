// Tự động sinh gọn từ public/clawd-gifs/ (bộ 400 GIF Clawd từ khiqwq/clawd-400).
export interface ClawdGifEntry {
  id: string;
  file: string;
  label: string;
  tags: string[];
}

const CLAWD_GIF_ID_ROWS: readonly string[] = [
  "001_cook_veggies 002_cook_pancake 003_cook_egg 004_chef_arrives 005_stir_soup",
  "006_vibe_headphones 007_vibe_nod 008_phones_on 009_astro_float 010_astro_spin",
  "011_astro_wave 012_astro_planet 013_astro_flag 014_guitar_rock 015_guitar_solo",
  "016_guitar_chill 017_rock_jump 018_desk_typing 019_desk_think 020_desk_coffee",
  "021_desk_flail 022_read_glasses 023_read_doze 024_read_stack 025_armchair_arrive",
  "026_walk_in 027_walk_out_door 028_stairs_climb 029_teleport 030_space_drop",
  "031_stretch_tall 032_bubble_wand 033_bubble_big 034_tea_talk 035_tea_sip",
  "036_idea_bulb 037_idea_ding 038_fidget_spinner 039_spinner_head 040_turn_around",
  "041_dj_deck 042_dj_vinyl 043_soccer_keepy 044_soccer_header 045_hardhat_hide",
  "046_hardhat_wrench 047_girder_walk 048_picnic_basket 049_pool_float 050_pool_peek",
  "051_sandboard 052_surf_wipeout 053_shades_drop 054_emo_joy_burst 055_emo_happy_skip",
  "056_emo_victory_dance 057_emo_hyper_bounce 058_emo_excited_vibrate 059_emo_wish_star 060_emo_proud_chest",
  "061_emo_smug_shades 062_emo_thumbs_up 063_emo_wink 064_emo_ticklish 065_emo_giggle",
  "066_emo_laugh_roll 067_emo_self_hug 068_emo_blow_kiss 069_emo_lovestruck 070_emo_heart_pound",
  "071_emo_daydream 072_emo_awe 073_emo_meditate 074_emo_calm_down 075_emo_jiayou",
  "076_emo_nihao 077_emo_high_five 078_emo_comfort 079_emo_furious_stomp 080_emo_boiling",
  "081_emo_tantrum 082_emo_grumpy_pout 083_emo_puffed_cheeks 084_emo_jealous 085_emo_sulk_cloud",
  "086_emo_sob_fountain 087_emo_pretty_please 088_emo_heartbreak 089_emo_lonely 090_emo_sad_shuffle",
  "091_emo_gloom 092_emo_bored_sigh 093_emo_impatient 094_emo_shock_jump 095_emo_relieved",
  "096_emo_scared 097_emo_nervous_sweat 098_emo_panic_circles 099_emo_mind_blown 100_emo_dizzy",
  "101_emo_confused 102_emo_awkward 103_emo_cringe 104_emo_embarrassed 105_emo_sneeze",
  "106_emo_hiccup 107_emo_facepalm 108_emo_eye_roll 109_emo_yawn 110_emo_mood_swings",
  "111_emo_mischief 112_emo_determined 113_emo_shy 114_life_pizza_munch 115_life_donut_toss",
  "116_life_icecream_melt 117_life_noodle_slurp 118_life_boba_straw 119_life_burger_stack 120_life_sushi_belt",
  "121_life_watermelon_seeds 122_life_popcorn_catch 123_life_cake_strawberry 124_life_apple_crunch 125_life_lemon_sour",
  "126_life_soda_fizz 127_life_dumpling_steam 128_life_cereal_pour 129_life_toast_pop 130_life_jelly_wobble",
  "131_life_smoothie_blend 132_life_fridge_raid 133_life_microwave_wait 134_life_cookie_jar 135_life_sweep_floor",
  "136_life_vacuum 137_life_washer_watch 138_life_laundry_line 139_life_wash_dishes 140_life_water_plant",
  "141_life_trash_out 142_life_iron_shirt 143_life_feather_duster 144_life_window_wipe 145_life_bubble_bath",
  "146_life_brush_teeth 147_life_bed_sleep 148_life_alarm_snooze 149_life_shower_sing 150_life_hair_dryer",
  "151_life_paint_easel 152_life_photo_polaroid 153_life_knit_scarf 154_life_fishing 155_life_video_game",
  "156_life_piano 157_life_drums 158_life_violin 159_life_karaoke 160_life_selfie",
  "161_life_phone_call 162_life_post_letter 163_life_crossword 164_life_jigsaw 165_life_yoyo",
  "166_life_kite 167_life_goldfish 168_life_feed_pet 169_life_origami_crane 170_life_carrot_pull",
  "171_life_tv_remote 172_life_dice_roll 173_dev_laptop_front 174_dev_terminal 175_dev_log_scroll",
  "176_dev_bug_squash 177_dev_bug_hunt 178_dev_compile_bar 179_dev_test_suite 180_dev_deploy_rocket",
  "181_dev_git_merge 182_dev_git_graph 183_dev_refactor 184_dev_rubber_duck 185_dev_this_is_fine",
  "186_dev_coffee_to_code 187_dev_keyboard_smash 188_dev_404 189_dev_hourglass 190_dev_thinking",
  "191_dev_wrench_gear 192_dev_docs_scroll 193_dev_lgtm 194_dev_pair_program 195_dev_red_pen",
  "196_dev_ship_it 197_dev_cloud_upload 198_dev_cpu_overheat 199_dev_infinite_loop 200_dev_todo",
  "201_dev_pomodoro 202_dev_slide_chart 203_dev_inbox_zero 204_dev_copy_paste 205_dev_task_topple",
  "206_dev_battery 207_dev_wifi_search 208_dev_matrix 209_dev_robot_arm 210_dev_pixel_editor",
  "211_dev_git_blame 212_dev_semicolon 213_dev_hello_world 214_dev_kanban 215_dev_ctrl_z",
  "216_dev_key_hop 217_dev_cursor_chase 218_dev_ai_chat 219_dev_pr_merged 220_dev_cable_plug",
  "221_dev_dark_mode 222_dev_packet_ping 223_dev_step_debug 224_dev_sudo 225_dev_patch_crack",
  "226_dev_node_modules 227_dev_ctrl_s 228_dev_contrib_graph 229_dev_reboot 230_dev_bsod",
  "231_dev_drag_drop 232_dev_zip 233_sport_bicycle_kick 234_sport_goal_kick 235_sport_goalie_dive",
  "236_sport_crossover 237_sport_dunk 238_sport_ball_spin 239_sport_tennis_serve 240_sport_ping_pong",
  "241_sport_baseball 242_sport_bowling 243_sport_golf_putt 244_sport_punch_bag 245_sport_karate_chop",
  "246_sport_sumo_stomp 247_sport_fencing 248_sport_barbell 249_sport_tire_flip 250_sport_dumbbell_curl",
  "251_sport_pushups 252_sport_squats 253_sport_pullups 254_sport_jump_rope 255_sport_hula_hoop",
  "256_sport_yoga_tree 257_sport_jumping_jacks 258_sport_treadmill 259_sport_jogging 260_sport_cycling",
  "261_sport_unicycle 262_sport_kickflip 263_sport_swim_laps 264_sport_diving_board 265_sport_archery",
  "266_sport_ballet 267_sport_headspin 268_sport_cartwheel 269_sport_trampoline 270_sport_parkour",
  "271_sport_juggling 272_sport_pogo 273_sport_roller_skates 274_sport_kayak 275_sport_finish_line",
  "276_sport_podium 277_sport_rowing_machine 278_sport_pom_poms 279_sport_tug_of_war 280_sport_limbo",
  "281_sport_banana_slip 282_sport_wall_bonk 283_sport_sprint_start 284_sport_high_jump 285_sport_frisbee",
  "286_sport_dodgeball 287_sport_rope_climb 288_sport_splits 289_sport_sack_race 290_sport_warmup",
  "291_sport_hurdles 292_sport_shot_put 293_cos_wizard_spell 294_cos_wizard_staff 295_cos_knight_shield",
  "296_cos_knight_horse 297_cos_pirate_spyglass 298_cos_pirate_treasure 299_cos_ninja_star 300_cos_ninja_dash",
  "301_cos_hero_fly 302_cos_hero_change 303_cos_royal_wave 304_cos_royal_knighting 305_cos_detective_trail",
  "306_cos_spy_sneak 307_cos_cowboy_lasso 308_cos_cowboy_tumbleweed 309_cos_firefighter_hose 310_cos_doctor_stethoscope",
  "311_cos_scarecrow 312_cos_scientist_potion 313_cos_mad_lightning 314_cos_robot_beep 315_cos_box_robot",
  "316_cos_dino_roar 317_cos_bunny_hop 318_cos_cat_purr 319_cos_frog_tongue 320_cos_viking_horn",
  "321_cos_magician_hat 322_cos_magician_cards 323_cos_mermaid_splash 324_cos_angel_flutter 325_cos_devil_fork",
  "326_cos_alien_ufo 327_cos_sailor_row 328_cos_puppeteer 329_cos_mail_delivery 330_cos_conductor_baton",
  "331_cos_sword_slash 332_cos_beekeeper 333_cos_lifeguard_ring 334_cos_mime_box 335_cos_mech_pilot",
  "336_cos_time_travel 337_cos_diver_helmet 338_cos_explorer_map 339_cos_crossing_guard 340_cos_jester_ball",
  "341_cos_princess_twirl 342_cos_ringmaster_hoop 343_cos_genie_lamp 344_cos_dragon_fire 345_cos_pilot_banner",
  "346_cos_teacher_chalk 347_cos_lumberjack_chop 348_cos_miner_lamp 349_sea_pumpkin_carve 350_sea_ghost_sheet",
  "351_sea_trick_treat 352_sea_witch_broom 353_sea_mummy_wrap 354_sea_vampire_cape 355_sea_skeleton_dance",
  "356_sea_bats_circle 357_sea_tree_star 358_sea_snowman_build 359_sea_santa_sack 360_sea_reindeer_bells",
  "361_sea_fireplace 362_sea_gingerbread_chase 363_sea_gift_unwrap 364_sea_snow_globe 365_sea_countdown",
  "366_sea_fireworks_watch 367_sea_party_popper 368_sea_sparkler_heart 369_sea_red_envelope 370_sea_sky_lantern",
  "371_sea_firecracker 372_sea_lion_dance 373_sea_fu_upside 374_sea_mooncake_moon 375_sea_dragon_boat",
  "376_sea_valentine_balloon 377_sea_easter_hunt 378_sea_birthday_candles 379_sea_umbrella_rain 380_sea_puddle_jump",
  "381_sea_thunderstorm 382_sea_rainbow 383_sea_snow_angel 384_sea_windy 385_sea_sandcastle",
  "386_sea_leaf_pile 387_sea_butterfly_chase 388_sea_fireflies 389_sea_telescope 390_sea_day_night",
  "391_sea_fog 392_sea_hail 393_sea_tornado 394_sea_ice_skate 395_sea_sledding",
  "396_sea_hot_cocoa 397_sea_snowball_fight 398_sea_rake_leaves 399_sea_dandelion 400_sea_heatwave",
];

export const CLAWD_GIFS: readonly ClawdGifEntry[] = CLAWD_GIF_ID_ROWS.flatMap((row) =>
  row.split(' ').map((id): ClawdGifEntry => ({
    id,
    file: `${id}.gif`,
    label: id.replace(/_/g, ' '),
    tags: id.split('_').slice(1),
  })),
);

export const CLAWD_GIF_MAP: ReadonlyMap<string, ClawdGifEntry> = new Map(
  CLAWD_GIFS.map((entry) => [entry.id, entry]),
);

export function isValidClawdGifId(gifId: unknown): gifId is string {
  return typeof gifId === 'string' && CLAWD_GIF_MAP.has(gifId);
}

export function getClawdGifPublicPath(gifId: string): string | null {
  const entry = CLAWD_GIF_MAP.get(gifId);
  if (!entry) return null;
  return `clawd-gifs/${entry.file}`;
}

// Các bước nhảy nguyên tố đều nguyên tố cùng nhau với 400 (2^4 × 5^2) nên slot 0..20 không bao giờ trùng GIF
const SLOT_STRIDE_PRIMES = [17, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];

function hashRoomCodeFnv1a(roomCode: string): number {
  const input = roomCode.trim().toUpperCase() || 'KIANA';
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Ánh xạ deterministically (roomCode, slot) → GIF Clawd không trùng lặp trong cùng phòng thi.
 */
export function getSlotClawdGif(roomCode: string, slot: number): ClawdGifEntry {
  const count = CLAWD_GIFS.length;
  const hash = hashRoomCodeFnv1a(roomCode);
  const start = hash % count;
  const step = SLOT_STRIDE_PRIMES[(hash >>> 8) % SLOT_STRIDE_PRIMES.length];
  const safeSlot = Math.max(0, Math.floor(slot));
  return CLAWD_GIFS[(start + safeSlot * step) % count];
}
