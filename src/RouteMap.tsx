import {Component,lazy,Suspense,type ComponentProps,type ReactNode} from 'react';

const LeafletRoute=lazy(()=>import('./DailyRouteMap'));

class MapBoundary extends Component<{children:ReactNode;onFail:()=>void}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true}}
 componentDidCatch(){this.props.onFail()}
 render(){return this.state.failed?null:this.props.children}
}

export function RouteMap(props:ComponentProps<typeof LeafletRoute>){
 return <MapBoundary onFail={props.onFail}>
  <Suspense fallback={<div className="day-map-placeholder" role="status">Memuat peta…</div>}>
   <LeafletRoute {...props}/>
  </Suspense>
 </MapBoundary>;
}
