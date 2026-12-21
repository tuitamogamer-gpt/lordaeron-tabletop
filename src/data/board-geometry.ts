/**
 * A planar tracing of the 2005 board, in the 1600 × 1108 reference photograph's
 * coordinates. Shared segments are the ONLY walking connections. Single-sided
 * segments border impassable terrain. No proximity/Voronoi inference is used.
 * Sources and review notes: docs/MAP.md and docs/MAP-AUDIT-2026-11-12.md.
 *
 * There are two boards. TRACED is the first tracing; campaigns begun before rules revision 4 were played on it and keep
 * it (LEGACY_BOARD). BOARD is the same tracing with six places put right against two photographs of the printed board.
 */
export type MapPoint = readonly [number, number];
export interface BoardShape { id: string; center: MapPoint; points: MapPoint[]; }
const shape = (id: string, x: number, y: number, outline: string): BoardShape => ({
 id, center: [x, y], points: outline.split(' ').map(pair => pair.split(',').map(Number) as [number, number]),
});
const TRACED: BoardShape[] = [
 // Tirisfal Glades. Agamand's eastern mountains separate it from Garren's Haunt.
 shape('agamand',355,258,'282,278 299,255 307,239 340,220 354,205 379,220 413,209 430,225 416,253 397,277 376,294 342,301 306,297'),
 shape('garrens-haunt',478,269,'443,228 472,237 518,219 526,258 520,281 501,295 491,320 460,314 431,302 405,303 422,277'),
 shape('monastery',624,238,'581,216 599,199 622,194 641,207 668,211 677,235 693,249 650,269 620,285 599,288 588,273 589,249 574,237'),
 shape('brightwater',552,288,'518,219 549,217 581,216 574,237 589,249 588,273 599,288 601,318 567,331 547,342 536,354 513,355 503,341 491,320 501,295 520,281 526,258'),
 shape('venomweb',658,328,'693,249 708,283 711,317 721,344 713,361 696,377 658,373 633,367 622,371 595,365 601,343 601,318 599,288 620,285 650,269'),
 shape('brill',449,351,'405,303 431,302 460,314 491,320 503,341 513,355 502,376 494,390 479,401 452,408 426,411 421,386 399,367 402,335'),
 shape('stillwater',325,334,'282,278 306,297 342,301 376,294 380,319 405,303 402,335 399,367 382,380 354,381 329,368 300,365 282,360 249,361 225,346 221,329 237,316 268,312'),
 shape('deathknell',252,414,'205,377 225,369 261,369 290,374 300,399 297,426 289,449 258,465 223,474 212,453 209,427 197,400'),
 shape('nightmare',352,407,'300,365 329,368 354,381 382,380 399,367 421,386 426,411 402,425 378,446 352,443 331,451 309,447 300,399 290,374'),
 shape('tirisfal-outpost',524,386,'601,318 601,343 595,365 573,368 557,385 540,415 520,428 502,410 479,401 494,390 502,376 513,355 536,354 547,342 567,331'),
 shape('balnir',580,417,'595,365 622,371 626,391 622,418 612,439 600,459 588,466 567,461 553,446 540,428 540,415 557,385 573,368'),
 shape('undercity',453,451,'426,411 452,408 479,401 502,410 520,428 509,451 509,480 486,495 460,502 438,489 420,489 400,472 384,463 378,446 402,425'),
 // Silverpine Forest. Pyrewood does not border Hillsbrad; Ambermill does.
 shape('shining',331,511,'252,532 277,504 309,489 346,484 366,472 384,463 400,472 420,489 397,496 385,521 355,535 326,539 318,565 289,559 274,573 257,541'),
 shape('north-tide',223,571,'155,520 252,532 257,541 274,573 289,559 318,565 309,587 285,606 270,629 244,634 216,626 188,635 176,605 170,558 153,550'),
 shape('fenris',435,569,'420,489 438,489 460,502 486,495 509,480 527,492 545,510 554,523 545,560 527,578 516,612 493,636 462,651 425,660 394,666 377,644 345,630 337,604 316,595 309,587 318,565 326,539 355,535 385,521 397,496'),
 shape('deep-elem',315,650,'309,587 316,595 337,604 345,630 377,644 394,666 390,704 363,727 336,741 294,755 291,710 287,685 291,656 270,629 285,606'),
 shape('sepulcher',229,668,'188,635 216,626 244,634 270,629 291,656 287,685 291,710 267,716 238,704 211,713 179,707 182,677'),
 shape('olsen',234,739,'179,707 211,713 238,704 267,716 291,710 294,755 297,790 270,777 242,787 207,779 187,789 180,762 171,738'),
 shape('ambermill',330,779,'390,704 363,727 336,741 294,755 297,790 297,820 285,839 292,873 316,870 342,882 365,874 387,878 409,869 424,863 426,848 399,835 371,835 370,804 375,776 389,743'),
 shape('pyrewood',246,838,'187,789 207,779 242,787 270,777 297,790 297,820 285,839 292,873 269,876 259,897 245,902 234,920 213,913 224,886 203,876 201,844 191,827'),
 // Alterac Mountains. Black mountain pockets leave only the drawn passes.
 shape('uplands',621,553,'545,510 563,507 599,521 644,529 661,542 677,569 695,588 676,602 645,599 628,593 606,574 580,563 545,560 554,523'),
 shape('dalaran',442,698,'516,612 493,636 462,651 425,660 394,666 390,704 398,717 422,726 439,744 470,724 487,701 512,694 495,680 493,655'),
 shape('alterac',568,646,'545,594 574,588 603,596 625,617 642,627 617,638 615,669 601,695 580,709 564,709 545,704 527,684 524,660 510,645 516,631 540,620'),
 shape('corrahn',514,759,'439,744 470,724 487,701 512,694 525,720 541,730 561,722 564,709 580,709 574,723 583,744 586,769 568,783 538,788 507,779 475,782 459,772 435,765'),
 shape('sohrans',636,698,'642,627 647,613 645,599 676,602 694,628 704,651 692,674 677,698 677,717 689,744 653,735 625,739 605,766 586,769 583,744 574,723 580,709 601,695 615,669 617,638'),
 shape('chillwind',728,659,'695,588 708,605 733,609 747,622 757,641 779,647 787,671 779,689 754,701 727,704 719,725 719,747 705,752 689,744 677,717 677,698 692,674 704,651 694,628 676,602'),
 // Hillsbrad Foothills.
 shape('fields',505,824,'475,782 507,779 538,788 568,783 570,812 550,833 517,842 483,850 453,841 433,834 443,812'),
 shape('tarren',640,788,'568,783 586,769 605,766 625,739 653,735 689,744 705,752 700,785 691,808 677,821 655,824 631,813 608,815 589,823 550,833 570,812'),
 shape('azure',479,884,'426,848 433,834 453,841 483,850 517,842 532,856 524,887 532,912 517,931 487,941 464,936 446,933 441,906 411,897 409,883 387,878 409,869 424,863'),
 shape('southshore',599,871,'517,842 550,833 589,823 608,815 631,813 655,824 677,821 691,836 714,842 690,860 673,888 643,910 628,917 603,913 571,927 549,927 517,931 532,912 524,887 532,856'),
 shape('durnholde',748,832,'677,821 691,808 700,785 705,752 719,747 741,766 753,786 778,792 800,805 815,806 824,823 807,850 781,865 753,875 726,859 714,842 691,836'),
 shape('aerie-valley',807,780,'719,747 731,736 744,750 754,773 777,768 804,756 823,735 833,747 864,753 850,772 834,788 815,806 800,805 778,792 753,786 741,766'),
 shape('dun-garok',697,921,'753,875 748,900 735,923 737,941 721,950 733,968 716,980 694,972 685,991 674,988 669,968 650,951 637,937 628,917 643,910 673,888 690,860 714,842 726,859'),
 shape('purgation',421,970,'446,933 464,936 487,941 466,967 449,990 421,1001 395,994 377,982 386,961 403,944 414,951'),
 // Western Plaguelands, including the narrow eastern road to Marris Stead.
 shape('hearthglen',780,242,'730,217 751,204 782,198 803,209 815,235 819,257 848,267 853,294 864,320 853,338 833,341 820,349 808,332 808,306 786,293 756,287 733,276 724,247'),
 shape('dalson',773,371,'786,293 808,306 808,332 820,349 813,380 799,409 793,429 768,444 745,452 729,430 707,411 726,384 740,357 744,329 739,313 754,297'),
 shape('weeping',883,408,'820,349 843,354 854,373 877,388 896,374 914,359 900,341 903,318 916,322 920,339 935,350 948,371 948,402 944,430 921,436 893,451 869,442 838,430 813,417 799,409 813,380'),
 shape('bulwark',675,452,'622,418 644,418 674,411 694,401 707,411 729,430 745,452 720,462 694,478 678,490 659,480 641,485 637,471 600,459 612,439'),
 shape('andorhal',736,500,'745,452 768,444 793,429 810,450 809,486 791,503 787,519 759,523 731,518 709,538 685,545 659,535 655,514 641,501 641,485 659,480 678,490 694,478 720,462'),
 shape('gahrron',841,465,'799,409 813,417 838,430 869,442 893,451 921,436 944,430 959,420 976,420 994,423 985,434 960,440 941,447 915,456 883,467 854,478 847,495 833,501 809,486 810,450 793,429'),
 shape('sorrow',765,548,'809,486 833,501 847,495 854,518 846,542 825,561 807,567 790,559 777,576 781,603 768,630 757,641 747,622 733,609 708,605 715,590 693,568 685,545 709,538 731,518 759,523 787,519 791,503'),
 shape('caer',943,516,'883,467 915,456 941,447 960,440 985,434 1003,449 1008,469 1031,480 1038,503 1027,520 1033,542 1016,558 978,568 965,578 943,585 923,577 908,568 883,575 869,559 846,542 854,518 847,495 854,478'),
 // The Hinterlands. The mountain cleft separates Altar of Zul and Jintha'Alor.
 shape('plaguemist',940,641,'908,568 923,577 943,585 965,578 960,605 966,634 978,650 980,675 1002,689 1003,704 984,711 978,728 967,737 942,725 925,708 915,683 905,674 903,644 911,610'),
 shape('aerie',887,714,'836,674 858,670 881,682 900,680 915,683 925,708 942,725 967,737 982,748 975,762 949,776 935,788 923,771 903,760 864,753 833,747 823,735 828,706'),
 shape('quel-danil',1045,697,'978,650 1004,649 1022,660 1047,655 1073,666 1090,662 1095,678 1111,690 1119,721 1095,731 1068,749 1039,759 1013,749 993,738 982,748 967,737 978,728 984,711 1003,704 1002,689 980,675'),
 shape('shadra',1007,801,'982,748 993,738 1013,749 1039,759 1052,782 1056,805 1069,822 1065,845 1051,853 1029,849 1005,852 982,841 960,834 949,813 935,788 949,776 975,762'),
 shape('altar',1122,779,'1119,721 1150,721 1180,728 1207,747 1194,764 1194,785 1179,774 1164,747 1147,755 1139,777 1146,803 1160,827 1150,849 1136,841 1121,852 1091,841 1069,822 1056,805 1052,782 1039,759 1068,749 1095,731'),
 shape('skulk',1183,685,'1090,662 1095,636 1117,612 1146,611 1170,628 1180,639 1201,645 1222,643 1251,650 1279,653 1291,660 1306,676 1286,697 1270,711 1238,724 1218,732 1207,747 1180,728 1150,721 1119,721 1111,690 1095,678'),
 shape('seradane',1242,579,'1180,639 1189,622 1187,593 1184,564 1187,542 1200,534 1228,531 1252,519 1272,514 1284,526 1290,549 1303,563 1290,576 1286,597 1293,614 1284,634 1279,653 1251,650 1222,643 1201,645'),
 shape('shaol',1284,735,'1306,676 1331,683 1361,685 1343,711 1332,737 1311,753 1309,779 1294,792 1281,780 1254,777 1236,782 1218,774 1194,785 1194,764 1207,747 1218,732 1238,724 1270,711 1286,697'),
 shape('jintha',1234,832,'1236,782 1254,777 1281,780 1294,792 1290,810 1299,843 1287,867 1271,889 1250,891 1233,881 1210,877 1192,863 1174,857 1175,838 1183,817 1176,800 1195,787 1218,783'),
 shape('overlook',1345,777,'1361,685 1375,712 1379,739 1368,766 1354,777 1362,796 1360,815 1337,818 1338,830 1361,855 1366,867 1352,875 1338,866 1321,838 1313,810 1313,790 1309,779 1311,753 1332,737 1343,711'),
 // Eastern Plaguelands.
 shape('stratholme',1077,151,'1028,124 1052,111 1078,108 1107,120 1124,145 1135,172 1117,181 1102,195 1080,200 1049,196 1035,187 1034,170 1012,156 1027,143'),
 shape('terrordale',1002,215,'1012,156 1034,170 1035,187 1049,196 1080,200 1097,210 1081,218 1056,221 1042,239 1017,260 989,254 961,240 945,220 945,201 960,184 989,174'),
 shape('northpass',1189,204,'1135,172 1150,179 1183,181 1180,162 1208,144 1231,150 1255,159 1272,176 1288,178 1271,197 1258,235 1235,239 1208,238 1177,232 1139,220 1107,215 1097,210 1080,200 1102,195 1117,181'),
 shape('plaguewood',1093,249,'1097,210 1107,215 1139,220 1177,232 1161,249 1167,272 1145,274 1114,271 1082,276 1047,272 1017,260 1042,239 1056,221 1081,218'),
 shape('blackwood',1230,276,'1177,232 1208,238 1235,239 1258,235 1273,264 1292,281 1302,307 1294,323 1268,313 1232,304 1213,302 1201,318 1190,311 1192,293 1178,279 1167,272 1161,249'),
 shape('eastwall',1315,231,'1288,178 1310,156 1339,138 1356,137 1371,153 1367,178 1364,196 1369,227 1359,266 1350,293 1332,307 1302,307 1292,281 1273,264 1258,235 1271,197'),
 shape('noxious',1415,272,'1350,293 1365,296 1379,284 1383,263 1382,247 1397,229 1420,222 1441,237 1454,259 1458,280 1451,293 1421,300 1391,310 1378,323 1361,318'),
 shape('fungal',1141,325,'1103,299 1131,282 1151,281 1168,296 1176,315 1166,337 1147,345 1129,358 1126,371 1108,373 1095,366 1085,351 1098,336 1100,318'),
 shape('marris',979,367,'883,265 900,249 919,251 932,270 946,300 964,319 990,330 1009,350 1027,360 1028,383 1021,411 1014,428 994,423 976,420 959,420 944,430 948,402 948,371 935,350 920,339 916,322 903,318 889,303'),
 shape('crown',1090,400,'1027,360 1053,354 1085,351 1095,366 1108,373 1126,371 1142,391 1154,402 1167,418 1133,426 1098,426 1073,429 1041,426 1014,438 1014,428 1021,411 1028,383'),
 shape('infectis',1237,353,'1192,293 1190,311 1201,318 1213,302 1232,304 1268,313 1294,323 1297,353 1294,372 1277,385 1263,371 1251,376 1232,393 1205,398 1186,407 1154,402 1142,391 1126,371 1129,358 1147,345 1166,337 1183,333 1187,316'),
 shape('pestilent',1366,359,'1302,307 1332,307 1350,293 1361,318 1378,323 1404,324 1429,336 1437,352 1425,366 1426,386 1432,400 1407,412 1382,413 1355,421 1346,414 1327,412 1316,394 1294,382 1277,385 1294,372 1297,353 1294,323'),
 shape('darrowshire',1109,461,'1014,438 1041,426 1073,429 1098,426 1133,426 1167,418 1178,438 1190,451 1184,472 1176,495 1155,501 1138,494 1117,473 1104,474 1084,479 1063,473 1043,453 1022,450'),
 shape('corins',1260,432,'1154,402 1186,407 1205,398 1232,393 1251,376 1263,371 1277,385 1294,382 1316,394 1327,412 1346,414 1346,442 1352,461 1324,467 1307,477 1285,474 1260,461 1234,453 1220,460 1205,449 1190,451 1178,438 1167,418'),
 shape('tyrs',1421,454,'1346,414 1355,421 1382,413 1407,412 1409,424 1428,421 1455,425 1480,431 1491,450 1489,467 1477,479 1454,481 1441,474 1428,482 1409,476 1395,479 1375,468 1352,461 1346,442'),
];

/**
 * Regions redrawn on 12. 11. 2026, each checked against both photographs at 6–9× (docs/MAP-AUDIT-2026-11-12.md):
 * - The unnamed field under Shining Strand has green borders to the north, west and east and only a cliff drawn to the south:
 *   it is part of Deep Elem Mine, not of North Tide's Hollow. North Tide's Hollow has no lake shore.
 * - Deep Elem Mine ends at the green line east of its name. The hills beyond it, up to the lake and Dalaran, are Ambermill's.
 * - Corrahn's Dagger does not reach the ring around the Ruins of Alterac: a black-edged ridge lies between them.
 * - The border between Sofera's Naze and Chillwind Point begins on the end of that ridge, so Sofera's Naze does not touch The Uplands.
 * - Gahrron's Withering ends at the closed, black-edged pocket north of the Caer Darrow lake and does not reach Marris Stead.
 * - Fungal Vale is ringed by a black-edged crescent on its east and south-east: it does not touch The Infectis Scar.
 */
const CORRECTED: Record<string, string> = {
 'north-tide': '155,520 252,532 257,541 274,573 285,606 270,629 244,634 216,626 188,635 176,605 170,558 153,550',
 'deep-elem': '309,587 316,595 337,604 345,630 377,644 347,656 344,707 294,755 291,710 287,685 291,656 270,629 285,606 274,573 289,559 318,565',
 ambermill: '390,704 394,666 377,644 347,656 344,707 294,755 297,790 297,820 285,839 292,873 316,870 342,882 365,874 387,878 409,869 424,863 426,848 399,835 371,835 370,804 375,776 389,743',
 corrahn: '439,744 470,724 487,701 512,694 525,720 541,730 561,722 574,723 583,744 586,769 568,783 538,788 507,779 475,782 459,772 435,765',
 sohrans: '642,627 647,613 662,632 680,655 684,678 677,698 677,717 689,744 653,735 625,739 605,766 586,769 583,744 574,723 580,709 601,695 615,669 617,638',
 chillwind: '695,588 708,605 733,609 747,622 757,641 779,647 787,671 779,689 754,701 727,704 719,725 719,747 705,752 689,744 677,717 677,698 684,678 680,655 662,632 647,613 645,599 676,602',
 weeping: '820,349 843,354 854,373 877,388 896,374 914,359 900,341 903,318 916,322 920,339 935,350 948,371 948,402 944,430 921,436 909,445 893,451 869,442 838,430 813,417 799,409 813,380',
 gahrron: '799,409 813,417 838,430 869,442 893,451 909,445 915,456 883,467 854,478 847,495 833,501 809,486 810,450 793,429',
 infectis: '1192,293 1190,311 1201,318 1213,302 1232,304 1268,313 1294,323 1297,353 1294,372 1277,385 1263,371 1251,376 1232,393 1205,398 1186,407 1154,402 1142,391 1126,371 1148,370 1166,355 1183,333 1187,316',
};

export interface BoardBorder { a: MapPoint; b: MapPoint; regions: string[]; }
export interface Board { shapes: BoardShape[]; byId: Record<string, BoardShape>; borders: BoardBorder[]; neighbors: Record<string, string[]>; }
const segmentKey = (a: MapPoint, b: MapPoint) => [a.join(','), b.join(',')].sort().join('|');
function board(shapes: BoardShape[]): Board {
 const segments = new Map<string, BoardBorder>();
 for (const region of shapes) region.points.forEach((a, i) => {
  const b = region.points[(i + 1) % region.points.length], key = segmentKey(a, b);
  const border = segments.get(key) ?? { a, b, regions: [] };
  border.regions.push(region.id); segments.set(key, border);
 });
 const borders = [...segments.values()];
 return { shapes, borders, byId: Object.fromEntries(shapes.map(s => [s.id, s])),
  neighbors: Object.fromEntries(shapes.map(shape => [shape.id, [...new Set(borders.filter(b => b.regions.includes(shape.id) && b.regions.length === 2).flatMap(b => b.regions.filter(id => id !== shape.id)))]])) };
}
/** The board of campaigns begun before rules revision 4. */
export const LEGACY_BOARD = board(TRACED);
/** The board of new campaigns. */
export const BOARD = board(TRACED.map(s => CORRECTED[s.id] ? shape(s.id, s.center[0], s.center[1], CORRECTED[s.id]) : s));
export const BOARD_SHAPES = BOARD.shapes, BOARD_BORDERS = BOARD.borders, BOARD_NEIGHBORS = BOARD.neighbors, BOARD_SHAPE_BY_ID = BOARD.byId;
export const BOARD_VIEW = { x: 135, y: 95, width: 1380, height: 920 };
export function pointInRegion(point: MapPoint, polygon: MapPoint[]): boolean {
 let inside = false;
 for (let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
  const [ax,ay]=polygon[j],[bx,by]=polygon[i],[x,y]=point;
  const cross=(x-ax)*(by-ay)-(y-ay)*(bx-ax);
  if(Math.abs(cross)<0.001&&x>=Math.min(ax,bx)-0.001&&x<=Math.max(ax,bx)+0.001&&y>=Math.min(ay,by)-0.001&&y<=Math.max(ay,by)+0.001)return true;
  if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
 }
 return inside;
}
/** Visibility paths keep a walking preview inside concave regions and passes. */
export function segmentInRegion(a: MapPoint,b: MapPoint,polygon: MapPoint[]): boolean {
 const ts=[0,1],dx=b[0]-a[0],dy=b[1]-a[1];
 for(let i=0;i<polygon.length;i++){
  const c=polygon[i],d=polygon[(i+1)%polygon.length],ex=d[0]-c[0],ey=d[1]-c[1],den=dx*ey-dy*ex;
  if(Math.abs(den)<0.00001)continue;
  const cx=c[0]-a[0],cy=c[1]-a[1],t=(cx*ey-cy*ex)/den,u=(cx*dy-cy*dx)/den;
  if(t>0&&t<1&&u>=0&&u<=1)ts.push(t);
 }
 ts.sort((a,b)=>a-b);
 return ts.slice(1).every((t,i)=>{const mid=(t+ts[i])/2;return pointInRegion([a[0]+mid*dx,a[1]+mid*dy],polygon);});
}
function interiorPath(start:MapPoint,end:MapPoint,polygon:MapPoint[]):MapPoint[]{
 const points=[start,end,...polygon],dist=points.map((_,i)=>i?Infinity:0),prev=points.map(()=>-1),visited=new Set<number>();
 while(visited.size<points.length){
  let at=-1;for(let i=0;i<points.length;i++)if(!visited.has(i)&&(at<0||dist[i]<dist[at]))at=i;
  if(at===1)break;visited.add(at);
  for(let i=0;i<points.length;i++)if(!visited.has(i)&&segmentInRegion(points[at],points[i],polygon)){
   const next=dist[at]+Math.hypot(points[i][0]-points[at][0],points[i][1]-points[at][1]);
   if(next<dist[i]){dist[i]=next;prev[i]=at;}
  }
 }
 const result:MapPoint[]=[];for(let at=1;at>=0;at=prev[at])result.unshift(points[at]);return result;
}
/** Previews join region centres. A played move joins the counter's actual places through the same pass. */
export function walkingLine(from:string,to:string,on:Board=BOARD,start?:MapPoint,end?:MapPoint):MapPoint[]{
 const a=on.byId[from],b=on.byId[to];
 const border=on.borders.filter(edge=>edge.regions.includes(from)&&edge.regions.includes(to))
  .sort((a,b)=>Math.hypot(b.b[0]-b.a[0],b.b[1]-b.a[1])-Math.hypot(a.b[0]-a.a[0],a.b[1]-a.a[1]))[0];
 if(!border)return [];
 const crossing:MapPoint=[(border.a[0]+border.b[0])/2,(border.a[1]+border.b[1])/2];
 return [...interiorPath(start??a.center,crossing,a.points),...interiorPath(crossing,end??b.center,b.points).slice(1)];
}
export const ZONE_COLORS: Record<string, { fill: string; border: string }> = {
 Tirisfal: { fill: '#756e3c', border: '#d57963' },
 Silverpine: { fill: '#455d46', border: '#63aa88' },
 Alterac: { fill: '#737977', border: '#b6bed1' },
 Hillsbrad: { fill: '#958244', border: '#75a9d5' },
 'Western Plaguelands': { fill: '#8b713d', border: '#e6a263' },
 'Eastern Plaguelands': { fill: '#6d5450', border: '#d7c66e' },
 Hinterlands: { fill: '#617443', border: '#ddd5b6' },
};
