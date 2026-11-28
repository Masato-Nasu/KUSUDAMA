import {handleGift} from '../../../lib/gifts.js';
export const onRequest = ({request, env}) => handleGift(request, env.DB);
