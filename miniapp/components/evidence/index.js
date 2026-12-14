Component({
  properties: {
    model: {type:Object, observer(value) {
      this.setData({selected:value ? value.index : 0, zoom:null, failed:false});
    }}
  },
  data: {selected:0, zoom:null, failed:false},
  methods: {
    select(e) { this.setData({selected:Number(e.currentTarget.dataset.index)}); },
    enlarge(e) {
      const pair = this.data.model.phases[this.data.selected].pair;
      this.setData({zoom:pair[Number(e.currentTarget.dataset.index)]});
    },
    close() { this.setData({zoom:null}); },
    unavailable() { this.setData({failed:true,zoom:null}); }
  }
});
