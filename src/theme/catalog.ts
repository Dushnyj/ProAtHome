import type { ThemeGroup } from './settings.ts'

export const themeFiles = ['bars', 'vitality', 'chat', 'targets', 'community', 'tabs', 'olympiad'] as const
export type ThemeFile = typeof themeFiles[number]

// The compiler keeps the original package spelling. These families are
// explicit contracts: a missing pressed state or animation frame is fatal.
export const finishes = ['glyph', 'menu', 'badge', 'plate', 'check', 'slider', 'column', 'system', 'glass', 'weight', 'news',
  'tooltip', 'filigree', 'parchment', 'socket', 'track', 'reward', 'signal', 'serverPanel', 'ribbon', 'letter', 'ranking', 'atlas', 'exchangeRail'] as const
export type Finish = typeof finishes[number]
interface Spec { group: ThemeGroup; finish: Finish; levels: number }
const family = new Map<string, Spec>()
function add(file: ThemeFile, group: ThemeGroup, finish: Finish, folder: string, names: string[],
  states = [''], levels = 1) {
  for (const name of names) for (const state of states) {
    const key = file + ':' + ((folder ? folder + '.' : '') + name + state).toLowerCase()
    if (family.has(key)) throw Error('Duplicate theme key: ' + key)
    family.set(key, { group, finish, levels })
  }
}
const buttons = ['', '_over', '_down']
const frames = (name: string, count: number) =>
  Array.from({ length: count }, (_, i) => name + '_anim' + String(i + 1).padStart(2, '0'))

add('targets', 'controls', 'check', 'Control', ['CheckBox'], ['', '_checked', '_unable', '_checked_unable'])
add('bars', 'controls', 'glyph', 'Frames', ['frames_df_btn_close', 'frames_df_btn_min'], buttons, 5)
add('chat', 'controls', 'glyph', 'FRAMECTRL', ['FrameClose', 'FrameMini'], ['Btn', 'Btn_over', 'OnBtn'])
add('chat', 'controls', 'glyph', 'ShortcutWnd',
  ['shortcut_expand', 'shortcut_expandv', 'shortcut_minimize', 'shortcut_minimizev'], buttons)
add('chat', 'controls', 'glyph', 'ChatWnd', ['chatting_sizecontrol'], ['', '_over'])
add('chat', 'controls', 'glyph', 'Button', ['slider_cursor', 'UpButton', 'DownButton', 'prev1', 'next1',
  'smallbutton1', 'smallbutton2'], buttons)
add('chat', 'controls', 'slider', 'Button', ['slider_back', 'slider_mark'])
add('chat', 'controls', 'column', 'ListCtrl', ['tab1', 'tab2', 'tab3'], buttons)
add('chat', 'controls', 'plate', 'ListCtrl', ['textback', 'TextSelect', 'textselect_over', 'textselect2', 'textselect2_over'])
add('chat', 'controls', 'glyph', 'QuestWnd', ['QuestWndToolTipBtn'])
add('chat', 'controls', 'glyph', 'QuestWnd', ['QuestWndUpBtn', 'QuestWndDownBtn'], ['', '_over'])
add('chat', 'controls', 'glyph', 'SCROLLBAR', ['ScrollBarUp', 'ScrollBarDown', 'ScrollBarLeft', 'ScrollBarRight'],
  ['Btn', 'Btn_Over', 'OnBtn'])
add('chat', 'controls', 'slider', 'SCROLLBAR', ['ScrollBarBack'])
add('chat', 'controls', 'column', 'SCROLLBAR', ['HorizontalSliderBarLeft', 'HorizontalSliderBarCenter',
  'HorizontalSliderBarRight'], ['', '_Over', 'On'])
add('vitality', 'windows', 'system', 'ChatWnd', ['chatting_system'])

add('bars', 'hud', 'glyph', 'Icon', ['Icon_DF_PetButton'], buttons)
add('chat', 'hud', 'glyph', 'PlayerStatusWnd', ['ps_sizecontrol1', 'ps_sizecontrol2', 'ps_sizecontrol2_over'])
add('chat', 'hud', 'plate', 'PlayerStatusWnd', ['ps_levelback'])
add('chat', 'hud', 'glyph', 'PARTYWND', ['party_Optionbutton', 'party_buffbutton'], buttons)
add('vitality', 'hud', 'badge', 'StatusWnd', ['PremiumBtn'], buttons)
add('vitality', 'hud', 'badge', 'StatusWnd', frames('PremiumBtn', 2))
add('vitality', 'hud', 'glyph', 'PartyWnd', ['PingMembersBtn'], buttons)
add('vitality', 'hud', 'glyph', 'PartyWnd', ['party_buffbutton'], ['_off', '_1', '_2', '_3', '_4'])
add('vitality', 'hud', 'glyph', 'PartyWnd', ['party_buffbuttonMax'], ['_off', '_1', '_2', '_3', '_4', '_5', '_6'])
add('vitality', 'hud', 'plate', 'TargetSkillsWnd', ['SkillProgress0_Bg', 'SkillProgress_Deco'])

add('bars', 'radar', 'badge', 'RadarMap', ['Radarmap_DF_RecommendBonusBtn'], buttons)
add('vitality', 'radar', 'badge', 'RadarMap', ['AchieveBtn', 'ChannelBtn'], buttons)
add('vitality', 'radar', 'badge', 'RadarMap', [...frames('StreamBtn', 2), 'StreamBtn_over', 'StreamBtn_down'])

add('bars', 'inventory', 'plate', 'InventoryWnd', ['Inventory_DF_TalismanAllow', 'Inventory_DF_TalismanSlot_Disable'])
add('vitality', 'inventory', 'plate', 'InventoryWnd', ['Inventory_DF_TalismanAllow', 'Inventory_enchant_bg'])
add('bars', 'inventory', 'glass', 'Gauges', ['Left', 'Center', 'Right'].map(x => 'Gauge_DF_Large_Weight_bg_' + x),
  ['1', '2', '3', '4', '5'])
// InventoryWnd @536445 binds the three stems; the client appends a warning level.
add('bars', 'inventory', 'weight', 'Gauges', ['Left', 'Center', 'Right'].map(x => 'Gauge_DF_Large_Weight_' + x),
  ['1', '2', '3', '4', '5'])
add('chat', 'inventory', 'menu', 'InventoryWnd', ['inventory_trash', 'inventory_recipe'], ['', '_over', '_drag'])
add('vitality', 'inventory', 'menu', 'InventoryWnd', ['RollTheDice', 'RollTheGold', 'RepostGift'], buttons)
add('vitality', 'inventory', 'menu', 'InventoryWnd', [...frames('RollTheGold', 15), ...frames('RepostGift', 10)])
add('bars', 'controls', 'menu', 'SystemMenuWnd', ['Post', 'Macro', 'Help', 'Option', 'ReStart', 'Exit']
  .map(k => 'SystemMenuWnd_df_' + k), buttons)
add('vitality', 'controls', 'menu', 'SystemMenuWnd', ['Board', 'Gold', 'Website']
  .map(k => 'SystemMenuWnd_df_' + k), buttons)
add('vitality', 'controls', 'menu', 'SystemMenuWnd', frames('CoinPurchase', 10))

// Stage 3 — standard High Five windows in the Scryde layout. Package
// prefixes matter: the expanded map and the normal map use different art.
// The NPC dialog and the recipe/trade lists use the *shared* CT1 controls.
// Old lookalikes in other packages are not additional edit targets.
const series = (count: number, pad = 1) =>
  Array.from({ length: count }, (_, i) => String(i + 1).padStart(pad, '0'))
add('chat', 'windows', 'tooltip', 'ToolTip', ['tooltip'], series(9))
add('targets', 'windows', 'tooltip', 'ToolTip', ['tool'], series(9, 2))
add('chat', 'windows', 'filigree', 'ToolTip', ['Tooltip_line'])
add('targets', 'windows', 'parchment', 'ToolTip', ['mini-tool01'])
add('chat', 'controls', 'plate', 'etc', ['textbackline'])
add('chat', 'controls', 'plate', 'MultiEdit', series(9, 2).map(i => 'M_inputbox' + i), ['', '_disable'])
add('bars', 'controls', 'glass', 'Misc', ['Misc_DF_SP_Back'])
add('vitality', 'controls', 'glass', 'DetailStatusWnd', ['Misc_DF_GS_Back_'], series(13))
add('vitality', 'controls', 'glyph', 'DetailStatusWnd', ['abilityIcon_A', 'abilityIcon_B', 'abilityIcon_C'],
  ['_default', '_down', '_over'])
// Frame 01 is fully transparent; never rewrite it.
add('vitality', 'controls', 'filigree', 'DetailStatusWnd', ['abilityIcon_ani'], series(10, 2).slice(1))

// Macro slot portraits, live quantities and trade status pictures are
// content, not chrome. They are sourced separately by extract-scene-content.
add('chat', 'controls', 'menu', 'MacroWnd', ['macro_edit'], ['', '_drag'])
add('vitality', 'controls', 'glyph', 'MacroWnd', ['prevnext'], buttons)
add('bars', 'controls', 'menu', 'Icon', ['Icon_DF_Recipe'], buttons)
add('bars', 'controls', 'glyph', 'PostWnd', ['PostWnd_DF_Btn_List'], buttons)
add('vitality', 'controls', 'glyph', 'ShopWnd', ['ShopWnd_DF_Arrow'])
add('chat', 'windows', 'parchment', 'RefineryWnd', ['refinewnd_back_Pattern'])
add('chat', 'inventory', 'socket', 'RefineryWnd', ['refineslot1', 'refineslot2', 'refineslot_item',
  'refineslot_mineral', 'refineslot_jemstone'], [''], 7)
add('vitality', 'windows', 'parchment', 'ItemEnchantWnd', ['ScrollInfoBg', 'BackPattern'])
add('vitality', 'windows', 'parchment', 'ItemJewelEnchantWnd', ['ArtifactEnchantBG'])
add('vitality', 'inventory', 'socket', 'ItemJewelEnchantWnd', ['ArtifactEnchantSlotBG', 'JewelEnchantSlot'])
add('vitality', 'inventory', 'socket', 'ItemLookChangeWnd', ['SlotBg_Weapon', 'SlotBg_Look', 'SlotBg_Armor', 'SlotBg_Equip'])
add('vitality', 'windows', 'parchment', 'ItemLookChangeWnd', ['DecoBg'])
add('vitality', 'inventory', 'socket', 'MagicSkillWnd', ['SkillEnchant_DF_Disable'])
add('bars', 'inventory', 'socket', 'SkillWnd', ['SkillWnd_DF_ResearchRootSlotBG', 'SkillWnd_DF_ResearchSkill',
  'SkillWnd_DF_Icon_Enchant_Number', 'SkillWnd_DF_Icon_Enchant_Number_Over'])
add('bars', 'controls', 'filigree', 'SkillWnd', ['SkillWnd_DF_ResearchRoot_'],
  ['Left', 'Right', 'LeftArrow', 'RightArrow', 'UpArrow', 'DownArrow'])
add('bars', 'controls', 'filigree', 'SkillWnd', ['SkillWnd_DF_ExpectationSkillArrow'])
add('bars', 'hud', 'track', 'Gauges',
  ['Dark', 'Divine', 'Earth', 'Fire', 'Water', 'Wind'].map(k => 'Gauge_DF_Attribute_' + k + '_bg_'),
  ['Left', 'Center', 'Right'])

// Map terrain, reward stamps, numbers, markers and compass masks stay native.
add('bars', 'controls', 'badge', 'Minimap', ['Blue', 'Red', 'Gray'].flatMap(c =>
  ['MiniMap_DF_MinusBtn_' + c, 'MiniMap_DF_PlusBtn_' + c]), buttons)
add('chat', 'controls', 'badge', 'Minimap', ['mapbutton_zoomin', 'mapbutton_zoomout'], ['1', '1_over', '2'])
add('chat', 'windows', 'plate', 'Minimap', ['mapwnd_back_max', 'mapshadow'])
add('vitality', 'windows', 'parchment', 'AttendCheckWnd', ['Attend_BgPattern', 'BottomBg', 'TopBg'])
add('vitality', 'controls', 'glyph', 'AttendCheckWnd', ['LeftButton', 'RightButton'], ['', '_over', '_disable'])
add('vitality', 'controls', 'filigree', 'AttendCheckWnd', ['Attend_DayObject_Arrow'])
add('vitality', 'inventory', 'reward', 'AttendCheckWnd', ['SlotBg_Empty', 'SlotBg_Highlight', 'SlotBg_Normal', 'SlotBg_Stamp'])
add('chat', 'controls', 'menu', 'ConsoleBtn', ['MailBtn', 'QuestBtn', 'TutorialBtn', 'PremiumItemBtn',
  'BirthDayPresentBtn'], ['', '_over', '_down', '_light'])
// Notice icons are independent of their second-frame aura. AchieveBtn has
// two solid glyphs rather than a halo and is left completely intact.
add('vitality', 'controls', 'signal', 'NoticeWnd', ['News', 'Gift', 'Ability', 'WorldExchange', 'Lock'],
  ['Btn_anim02'])
add('vitality', 'controls', 'filigree', 'ScrydeTimerWnd', frames('RewardIconFrame', 22))
add('vitality', 'controls', 'filigree', 'AbnormalCancelWnd', ['CancelIconFrame'])
add('bars', 'controls', 'menu', 'Icon', ['Action', 'Clan', 'Inventory', 'Map', 'Quest', 'Skill', 'SystemMenu',
  'Character'].map(k => 'Icon_DF_MenuWnd_' + k), buttons)
add('bars', 'controls', 'menu', 'Icon', ['Inventory', 'MacroList', 'MacroEdit', 'Minimap', 'Pet', 'herochat']
  .map(k => 'Icon_df_Min_' + k), buttons)
add('chat', 'shortcuts', 'glyph', 'ShortcutWnd', ['joypad_lock', 'joypad_unlock', 'shortcut_prevv',
  'shortcut_nextv', 'shortcut_prev', 'shortcut_next', 'shortcut_rotate'], buttons)
add('bars', 'shortcuts', 'plate', 'FlightShipCtrlWnd', ['FlightShipCtrlWnd_DF_AltitudeInfo_Bg',
  'FlightShipCtrlWnd_DF_SteerCtrl_Bg', 'FlightShipCtrlWnd_DF_SteerCtrl'])

// Scryde. Only controls, structural backgrounds and borders are writable.
// In particular: no news banners, customer artwork, text sprites, currency
// or product icons. The keys below are checked against the stock export.
// BoardWnd @160112: the animated sixth tab belongs to patch, not CT1.
add('vitality', 'community', 'news', 'Tab', ['NewsTab_anim01', 'NewsTab_anim02', 'NewsTab_anim01_over'])
add('community', 'community', 'ribbon', 'NewButton', [
  'helpful_btn', 'hyperlink_btn', 'teleport_btn', 'shop_btn', 'bag_btn', 'Button36_DF',
  ...['Campaign', 'contribution', 'Awake', 'Area', 'Level', 'Reset', 'Event', 'New', 'Sale', 'Best']
    .map(x => 'HtmlWnd_DF_' + x),
  ...['acceptable', 'armor', 'dynasty', 'farm', 'moirai', 'Lmoirai'].map(x => 'quest_btn_' + x),
], buttons)
add('community', 'community', 'ribbon', 'Color', [
  'Orange', 'Red', 'Blue', 'Blue2', 'Blue3', 'Blue4', 'Green', 'Love', 'Black', 'Pink',
].map(color => color + 'Button_DF').concat('RedButtonX_DF'), buttons)
add('community', 'community', 'ribbon', 'Button', ['Button29red_DF', 'Button29_DF', 'Button29Blue_DF'],
  [...buttons, '_Disable'])
add('community', 'community', 'ribbon', 'Button', [
  'ValButton_DF', 'ValPinkButton_DF', 'Button29Green_DF', 'Button23Red_DF', 'Button29red2_DF',
  'Obt_btn_DF', 'DS_btn_DF', 'EpicChangeBtn_DF', 'MarcelaBtn_DF', 'Iced_BTN_DF', 'SP_btn_DF',
  'PurpleButton_DF', 'Button24_DF', 'Button_BUFF_DF', 'Sum_btn_DF',
], buttons)
add('community', 'community', 'ribbon', 'Event',
  ['Cancel_Btn_DF', 'BackBtn_DF', 'Neutral_Btn_DF', 'Olympiad_Btn_DF'], buttons)
add('community', 'community', 'ribbon', 'GoldButton', ['GoldButton_DF', 'GoldButton140x36'], buttons)
add('community', 'community', 'serverPanel', 'frame', ['GroupDeco_DF', 'Pattern_Deco_White',
  'Windows_DF_Drawer_Bg', 'frame_rating', 'cb_divider', 'cb_frame', 'Pattern_Deco_Blue',
  'Pattern_Deco_DBlue', 'Pattern_Deco_Purple', 'Pattern_Deco_Yellow', 'Attend_BgPattern'])
add('community', 'community', 'glyph', 'Arrow', ['btn_arrow_left_new', 'btn_arrow_right_new'], buttons)
add('community', 'community', 'glyph', 'Cb_friends',
  ['Button_DF_FriendMail', 'Button_DF_FriendDelete', 'Button_DF_FriendAdd'], buttons)
add('community', 'community', 'serverPanel', 'helper_nav', ['bg_loc', 'bg_rec'])
add('community', 'achievements', 'ribbon', 'Achiv', ['Done_DF', 'Reset_DF', 'Go_DF', 'GoldListCTRL_DF_Title'], buttons)
add('community', 'achievements', 'glyph', 'Achiv', ['Done16', 'Done32', 'Reset16', 'Reset32',
  'CheckBox_checked_Over', 'CheckBox_Over'])
add('vitality', 'services', 'filigree', 'ScrydeServicesWnd', ['ServiceBtnGlow'])
add('vitality', 'services', 'ribbon', 'ScrydeServicesWnd', ['HtmlWnd_BTN01'], buttons)
add('tabs', 'services', 'letter', 'SubTab', ['SubTabButton_A', 'SubTabButton_B', 'SubTabButton_C'],
  [...buttons, '_disable', '_selected'])

function market(finish: Finish, names: string[], states = ['']) {
  add('vitality', 'exchange', finish, 'WorldExchangeWnd', names.map(n => 'WE_' + n), states)
}
market('socket', ['BlessWndMainSlot', 'ItemWindow_DF_SlotBox_Default'])
market('glyph', ['BTN_InputBoxlayClose'], ['_Normal', '_Over', '_Disable'])
market('glyph', ['Button_DF_Help', 'CollectionSystemWnd_CloseBigBtn'], buttons)
market('glyph', ['Button_DF_Input', 'Button_DF_Small', 'DownBTN', 'UpBTN', 'BtnEditDown', 'BtnEditUp',
  'BackBtn', 'RefreshBtn'], [...buttons, '_disable'])
market('glyph', ['List_Arrow_Down', 'List_Arrow_Up'])
market('ribbon', ['LCoinShopWnd_DF_Button', 'LCoinShopWnd_Buy_Button'], buttons)
market('check', ['CheckBox'], ['', '_checked', '_unable', '_checked_unable'])
market('ribbon', ['Button29'], ['_DF', '_Disable', '_Down', '_Over'])
market('ribbon', ['Button_DF', 'Button_DF_Large'], [...buttons, '_Disable'])
market('ribbon', ['Tab_Left', 'Tab_Right', 'PrivateShopFindWnd_Tab_Center', 'PrivateShopFindWnd_Tab_Right'],
  ['_Selected', '_Unselected', '_Unselected_Over'])
market('exchangeRail', ['Frame_DF_Hor_Large_Left', 'Frame_DF_Hor_Large_Right', 'Frame_DF_Hor_Large_Center'])
market('serverPanel', ['Frame_BgLight', 'ClanWnd_ShadowDivider2', 'Frame_MainBG', 'HeaderTextBg', 'List_HeaderEdge',
  'PrivateShopFindWnd_List_Header01', 'PrivateShopFindWnd_List_Header02', 'StretchPassword_DF_EditBox',
  'Window_LineEditor', 'Window_LineFrame', 'Windowpattern', 'Windows_DF_Drawer_Bg', 'pannel_lookChange',
  'PatternBg', 'TopImg'])
market('ribbon', ['BTNEnchant', 'BTNBlueGreen'], ['_Normal', '_Disable', ...series(29, 4).map(n => '_Over_' + n)])

add('chat', 'special', 'track', 'SSQWnd', ['ssq_bar1back', 'ssq_bar2back'])
add('vitality', 'special', 'socket', 'ChoicesWnd', ['ChoicesIconFrame', 'ChoicesSlotBg'])
add('vitality', 'special', 'ribbon', 'ChoicesWnd', ['ChoicesSlotBtn'])
add('vitality', 'special', 'serverPanel', 'AbilityWnd',
  ['AbilityIBgLine', 'AbilitySlotDown', 'AbilitySlotOver', 'AbilityTextBg', 'HeaderLongBg'])
add('vitality', 'special', 'serverPanel', 'AbilityWnd', ['AbilityBg01', 'AbilityBg02', 'AbilityBg03'])
add('vitality', 'special', 'ribbon', 'AbilityWnd', ['AbilityGreenBtn', 'AbilityRedBtn'], [...buttons, '_disable'])
add('vitality', 'special', 'menu', 'LeaderboardWnd', ['Icon_DF_Min_Leaderboard'], buttons)
add('vitality', 'special', 'ranking', 'LeaderboardWnd', ['Leaderboard_Row_Bg_'],
  ['Blue', 'Cyan', 'Gray', 'Green', 'Orange', 'Pink', 'Purple', 'Red', 'White', 'Yellow'])

add('olympiad', 'olympiad', 'atlas', '', ['olympiadArenaListWnd_I9'], [''], 11)
add('olympiad', 'olympiad', 'atlas', '', ['olympiadResultWnd_I7'], [''], 12)

export const requiredMaterials: ReadonlyMap<string, Spec> = family

export function describe(file: ThemeFile, path: string) {
  const part = family.get(file + ':' + path.toLowerCase())
  if (part) return part
  const group = surfaceGroup(file, path)
  return group && { group, levels: 1, finish: undefined }
}

// Object allowlist. Neither the old mod's asset list nor a user's installed artwork
// is a source of inputs. Never tint functional markers, game icons or pose masks.
function surfaceGroup(file: ThemeFile, path: string): ThemeGroup | undefined {
  if (file === 'targets' || file === 'community' || file === 'tabs' || file === 'olympiad') return
  // CH3 has its own lookalike Frames, Windows, etc. Do not select them
  // through the CT1/patch rules. Only real ChatWnd and scrollbar controls.
  if (file === 'chat') {
    if (/^ChatWnd\.chatting_back[1-4]$/.test(path)) return 'windows'
    if (/^ChatWnd\.chatting_tab([123]|2_over)$/.test(path) ||
        /^Msn\.chatting_msn4(_over|_down)?$/.test(path) ||
        /^QuestWnd\.QuestWnd(Minus|Plus)Btn(_over)?$/i.test(path) ||
        /^SCROLLBAR\.SliderBar(Top|Center|Bottom)(On|_over)?$/i.test(path)) return 'controls'
    return
  }
  if (file === 'vitality') {
    if (/^ChatWnd\.chatting_((option|fontsize)(1|1_over|2)|imeen)$/.test(path)) return 'controls'
    if (/^AutoShotItemWnd\.(header_(weapon|pet)|shotbg_(Weapon|Pet)(Warrior|Magic)|AutoShot_Panel|SubWndArrow_(W|H))$/i.test(path)) return 'shortcuts'
  }
  const [family, name] = path.split('.')
  if (!name) return
  switch (family) {
    case 'Windows':
      // PartyWndCompact shares its backplate with ShortcutWndHorizontal;
      // resolve a single owner instead of painting the texture twice.
      if (/^Windows_DF_Small(_Vertical)?_Bg$/.test(name)) return 'shortcuts'
      if (/^Windows_DF_Small_Vertical_SizeControl_Bg/.test(name)) return 'hud'
      if (!name.includes('Logon')) return 'windows'
      break
    case 'Frames': return /Btn/i.test(name) ? 'controls' : 'windows'
    case 'GroupBox': case 'Divider': return 'windows'
    case 'Button': if (name !== 'emptyBtn') return 'controls'; break
    case 'ListCtrl': if (!/^(Style_Icon|Icon_Adena)/i.test(name)) return 'controls'; break
    case 'Combobox': case 'EditBox': case 'ScrollBar': case 'tab': case 'RadioCtrl': return 'controls'
    case 'ContextMenu': if (/^Context(_Divider|Btn|MenuBg)$/.test(name)) return 'controls'; break
    case 'RadarMap':
      if (/^RadarMap_DF_(Bg|EmptyBg|GroupBox|FlightStateBg|Altitude_(Bg|Frame)|OptionBg|Highlight|Ring|PlusMinusBtn_Ring|OptionBtn_Ring|(Minus|Plus|Option)Btn(_Down|_Over)?)$/i.test(name)) return 'radar'
      break
    case 'ShortcutWnd':
      if (/^ShortcutWnd_DF_((GamePad_)?SlotGroup(Box|Line)V?|NumberGroupBox|Back_Over|Select)$|^(Up|Down|Left|Right|Rotate|Lock|Unlock|ToolTipMax|ToolTipMin)(_Down|_Over)?$/i.test(name)) return 'shortcuts'
      break
    case 'InventoryWnd':
      if (/^Inventory_(DF_(EquipBg|EquipSlot|JewelSlot|CloakSlot_Disable|Btn_(Align|RotateLeft|RotateRight)(_Down|_Over)?)|brooch_panel)$|^ClearBtn(_Down|_Over)?$/i.test(name)) return 'inventory'
      break
    case 'ItemWindow':
      if (name === 'SlotBox_Default') return 'shortcuts'
      if (/^(ItemWindow_DF_)?(Frame(_Down|_Over|_Undrag)?|SlotBox(_Default|_2x2|_3x2|_4x2|_BeltExpand|_Disable)?)$/i.test(name)) return 'inventory'
      break
    case 'Gauges': case 'StatusWnd':
      if (/^Gauge_DF_(Large_|Small_|Pet_)?(hp|mp|cp|exp|food|lifeForce)(_LifeForce)?_bg_(Left|Center|Right)(_LifeForce)?$/i.test(name)) return 'hud'
      break
    case 'TargetStatusWnd': if (/^(FlagIcon|TargetIcon)_Frame$/.test(name)) return 'hud'; break
    case 'PartyWnd': if (/^(NewClassIconFrame|ClassIconFrame|ps_levelback|Resurrected_Back_DF)$/.test(name)) return 'hud'; break
  }
  return undefined
}
