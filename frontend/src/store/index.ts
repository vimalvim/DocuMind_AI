import { configureStore } from "@reduxjs/toolkit";
import auth from "./authSlice";
import documents from "./documentsSlice";
import chat from "./chatSlice";

export const makeStore = () => configureStore({ reducer: { auth, documents, chat } });
export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
