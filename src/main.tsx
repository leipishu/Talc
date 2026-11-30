import { render } from "solid-js/web";
import { App } from "./app/App";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/panels.css";

const root = document.getElementById("root");
if (root) render(() => <App />, root);
